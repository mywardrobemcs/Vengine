"""Speaks every line of a job: several takes each, the clearest one kept, and
the exact moment every word is said. Writes work/voice/*.wav and work/voice.json.

Another voice service is another class here: give it `rate` and `say(text, take)`
returning mono samples, add it to PROVIDERS, and name it in the job's "voice".
"""
import difflib, json, multiprocessing as mp, os, pathlib, re, sys, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
letters = lambda s: re.sub("[^a-z]", "", s.lower())


class Chatterbox:
    # (expression, how closely it follows the sample's pace): the first is the house style.
    STYLES = [(.65, .4), (.55, .5), (.75, .4), (.5, .5), (.6, .3)]

    def __init__(self, cfg):
        import torch, perth
        torch.set_num_threads(cfg["threads"])
        if perth.PerthImplicitWatermarker is None:
            perth.PerthImplicitWatermarker = perth.DummyWatermarker
        from chatterbox.tts import ChatterboxTTS
        self.torch, self.m = torch, ChatterboxTTS.from_pretrained("cpu")
        self.m.prepare_conditionals(str(ROOT / "voices" / f"{cfg.get('name', 'warm')}.wav"), exaggeration=.65)
        self.rate = self.m.sr

    def say(self, text, take):
        ex, cfg = self.STYLES[take % len(self.STYLES)]
        self.torch.manual_seed(100 + take)
        return self.m.generate(text, exaggeration=ex, cfg_weight=cfg, temperature=.75).squeeze().numpy()


class ElevenLabs:
    """For later. Needs ELEVENLABS_API_KEY and a voice id in the job's "voice.name"."""
    rate = 24000

    def __init__(self, cfg):
        self.voice, self.model, self.key = cfg["name"], cfg.get("model", "eleven_multilingual_v2"), os.environ["ELEVENLABS_API_KEY"]

    def say(self, text, take):
        import numpy as np
        r = urllib.request.Request(f"https://api.elevenlabs.io/v1/text-to-speech/{self.voice}?output_format=pcm_24000",
                                   json.dumps({"text": text, "model_id": self.model, "seed": 100 + take}).encode(),
                                   {"xi-api-key": self.key, "Content-Type": "application/json"})
        with urllib.request.urlopen(r, timeout=120) as f:
            return np.frombuffer(f.read(), "<i2").astype("float32") / 32768


PROVIDERS = {"chatterbox": Chatterbox, "elevenlabs": ElevenLabs}


def lines(job):
    return [(f"{s['id']}.{i}", b) for s in job["scenes"] for i, b in enumerate(s.get("beats", []))]


def trim(a, sr):
    import numpy as np
    loud = np.where(np.abs(a) > .012)[0]
    return a[max(0, loud[0] - int(.03 * sr)):loud[-1] + int(.12 * sr)] if len(loud) else a


def record(args):
    """One worker: its share of (key, text, take)."""
    work, cfg, todo = args
    import soundfile as sf
    voice = PROVIDERS[cfg["provider"]](cfg)
    for key, text, take in todo:
        f = f"{work}/voice/{key}_{take}.wav"
        if not os.path.exists(f):
            sf.write(f, trim(voice.say(text, take), voice.rate), voice.rate)
        print("take", flush=True)


def speak(work, cfg, todo):
    if not todo:
        return
    n = min(cfg["workers"], len(todo))
    share = [(work, cfg, todo[i::n]) for i in range(n)]
    if n == 1:
        return record(share[0])
    with mp.get_context("spawn").Pool(n) as pool:
        pool.map(record, share, chunksize=1)


class Ear:
    """Listens back: did it say the words, and when was each one said?"""

    def __init__(self):
        from faster_whisper import WhisperModel
        self.m = WhisperModel("small.en", device="cpu", compute_type="int8", cpu_threads=os.cpu_count() or 4)

    def hear(self, f):
        import numpy as np, soundfile as sf
        a, sr = sf.read(f)
        b = np.interp(np.arange(0, len(a) * 16000 // sr) * sr / 16000, np.arange(len(a)), a).astype("float32")
        return [w for s in self.m.transcribe(b, beam_size=3, word_timestamps=True)[0] for w in s.words], len(a) / sr

    def score(self, text, f):
        ws, dur = self.hear(f)
        said, want = letters("".join(w.word for w in ws)), letters(text)
        s = difflib.SequenceMatcher(None, said, want, autojunk=False).ratio() if said else 0
        pace = len(text) / max(dur, .1)
        hush = max([b.start - a.end for a, b in zip(ws, ws[1:])] or [0])
        return s - max(0, 10 - pace) * .03 - max(0, pace - 22) * .03 - max(0, hush - .9) * .2, ws, dur


def when(ws, shown, dur):
    """Start of each shown word, matched to the heard ones by letters (so "$5" and "five dollars" agree)."""
    import numpy as np
    size = lambda w: len(letters(w)) or 1
    if not ws:
        n = sum(size(w) for w in shown) or 1
        return [round(sum(size(w) for w in shown[:i]) / n * dur, 3) for i in range(len(shown))]
    total, pts, c = sum(size(w.word) for w in ws), [], 0
    for w in ws:
        pts += [(c, w.start), (c + size(w.word) - .01, w.end)]
        c += size(w.word)
    n, q, out = sum(size(w) for w in shown), 0, []
    for w in shown:
        out.append(round(float(np.interp(q / n * total + .002, [p[0] for p in pts], [p[1] for p in pts])), 3))
        q += size(w)
    return out


def guess(job):
    """No voice, only its likely length: for checking a script quickly."""
    o = {}
    for k, b in lines(job):
        shown = (b.get("show") or b.get("say") or "").split()
        dur = max(.8, len(b.get("say") or "") / 15) if b.get("say") else 0
        o[k] = {"len": round(dur, 3), "words": when([], shown, dur)}
    return o


def make(work, job):
    import shutil, soundfile as sf
    cfg = {"provider": "chatterbox", "takes": 2, **(job.get("voice") or {})}
    cores = os.cpu_count() or 4
    cfg = {"workers": max(1, cores // 2), "threads": 2, **cfg}
    os.makedirs(f"{work}/voice", exist_ok=True)
    L = [(k, b) for k, b in lines(job) if b.get("say")]
    # "sound" is how a line is spelled for the voice when that differs from what is meant.
    text = {k: (b.get("sound") or b["say"]).strip() for k, b in L}
    takes = max(1, int(cfg["takes"]))
    speak(work, cfg, [(k, text[k], t) for t in range(takes) for k in text])
    ear, best = Ear(), {}

    def judge(ks, ts):
        for k in ks:
            for t in ts:
                f = f"{work}/voice/{k}_{t}.wav"
                s, ws, dur = ear.score(text[k], f)
                s -= .01 * t          # the house style wins a tie
                if k not in best or s > best[k][0]:
                    best[k] = (s, ws, dur, f)
    judge(text, range(takes))
    for extra in range(takes, takes + 2):
        weak = [k for k in text if best[k][0] < .86]
        if not weak:
            break
        speak(work, cfg, [(k, text[k], extra) for k in weak])
        judge(weak, [extra])
    o, warn = guess(job), []
    for k, b in L:
        s, ws, dur, f = best[k]
        shutil.copy(f, f"{work}/voice/{k}.wav")
        o[k] = {"len": round(dur, 3), "words": when(ws, (b.get("show") or b["say"]).split(), dur)}
        if s < .8:
            warn.append(f"Listen to this line, the voice may have slipped: {b['say']}")
    return o, warn


if __name__ == "__main__":
    w = sys.argv[1]
    j = json.load(open(f"{w}/job.json"))
    v, warn = make(w, j)
    json.dump(v, open(f"{w}/voice.json", "w"))
    print(len(v), "lines", warn)
