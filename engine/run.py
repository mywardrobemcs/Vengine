"""Runs one job. With FILM_ONLY=scene,scene a preview films just those again.

  python -m engine.run job <id>                     fetch it, make it, hand it over
  python -m engine.run preview <job.json> <folder>  film it without the voice and lay out one still per line
  python -m engine.run local <job.json> <folder>    everything, kept on this machine

This repository is public and so are its logs: nothing about a job is ever
printed, only how far along it is. Reasons for a failure go to the hub.
"""
import json, os, pathlib, shutil, subprocess, sys, time, urllib.error, urllib.request, uuid

HERE = pathlib.Path(__file__).resolve().parent


class Problem(Exception):
    pass


class Hub:
    def __init__(self, jid):
        self.base, self.key, self.jid = os.environ["HUB_URL"].rstrip("/"), os.environ["HUB_KEY"], jid

    def call(self, tail, data=None, headers=None, timeout=60):
        r = urllib.request.Request(f"{self.base}/{self.jid}/{tail}", data, {"Authorization": f"Bearer {self.key}", "Accept": "application/json", "User-Agent": "engine", **(headers or {})})
        for go in range(4):
            try:
                with urllib.request.urlopen(r, timeout=timeout) as f:
                    return json.loads(f.read() or b"{}")
            except urllib.error.HTTPError as e:
                if e.code < 500 or go == 3:
                    raise Problem(f"the hub answered {e.code}") from None
            except OSError:
                if go == 3:
                    raise Problem("the hub could not be reached") from None
            time.sleep(10 * (go + 1))

    def tell(self, **kw):
        try:
            self.call("progress", json.dumps(kw).encode(), {"Content-Type": "application/json"})
        except Problem as e:
            print(f"could not report progress: {e}")

    def deliver(self, files, meta):
        """Streams the files from disk; a video is never held in memory."""
        mark = uuid.uuid4().hex
        body = f"{pathlib.Path(files['cover']).parent}/upload.bin"
        with open(body, "wb") as o:
            o.write(f'--{mark}\r\nContent-Disposition: form-data; name="meta"\r\n\r\n{json.dumps(meta)}\r\n'.encode())
            for k, f in files.items():
                kind = "video/mp4" if f.endswith("mp4") else "image/jpeg"
                o.write(f'--{mark}\r\nContent-Disposition: form-data; name="{k}"; filename="{k}.{f[-3:]}"\r\nContent-Type: {kind}\r\n\r\n'.encode())
                with open(f, "rb") as i:
                    shutil.copyfileobj(i, o)
                o.write(b"\r\n")
            o.write(f"--{mark}--\r\n".encode())
        for go in range(3):
            with open(body, "rb") as f:
                r = urllib.request.Request(f"{self.base}/{self.jid}/done", f, {"Authorization": f"Bearer {self.key}", "Accept": "application/json", "User-Agent": "engine", "Content-Type": f"multipart/form-data; boundary={mark}", "Content-Length": str(os.path.getsize(body))})
                try:
                    with urllib.request.urlopen(r, timeout=900) as a:
                        return json.loads(a.read())
                except urllib.error.HTTPError as e:
                    if e.code < 500:
                        raise Problem(f"the hub refused the finished video ({e.code}): {e.read(400).decode(errors='replace')}") from None
                except OSError:
                    pass
            time.sleep(30)
        raise Problem("the finished video could not be handed over")


def node(script, work, *a, env=None):
    err = pathlib.Path(work, "error.txt"); err.unlink(missing_ok=True)
    p = subprocess.run(["node", str(HERE / script), str(work), *a], stderr=subprocess.PIPE, env={**os.environ, **(env or {})})
    if p.returncode:
        raise Problem(err.read_text() if err.exists() else p.stderr.decode(errors="replace")[-600:])


def make(work, job, say=lambda s: None):
    from . import mix, voice
    say("voice"); print("voice")
    v, warn = voice.make(str(work), job)
    pathlib.Path(work, "voice.json").write_text(json.dumps(v))
    say("filming"); print("filming")
    node("film.js", work)
    out, info = {}, {}
    variants = [x for x in ("instagram", "youtube") if any(s.get("only") == x for s in job["scenes"])] or ["main"]
    for name in variants:
        say("editing"); print("editing")
        node("render.js", work, name)
        mix.mix(str(work), name)
        f = f"{work}/out/{name}.mp4"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f"{work}/out/{name}.silent.mp4", "-i", f"{work}/out/{name}.wav", "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-af", "loudnorm=I=-15:TP=-1.5:LRA=9", "-ar", "48000", "-movflags", "+faststart", "-shortest", f], check=True, stderr=subprocess.DEVNULL)
        d = json.loads(pathlib.Path(work, "out", f"{name}.json").read_text())
        out[name] = f; info[name] = {"seconds": round(d["end"], 1), "chapters": d["chapters"]}
    return out, info, warn, f"{work}/out/{variants[0]}.jpg"


def prepare(folder, job):
    work = pathlib.Path(folder).resolve(); work.mkdir(parents=True, exist_ok=True)
    (work / "job.json").write_text(json.dumps(job))
    # Pictures are fetched once, so a slow site can't spoil a frame.
    pics = []
    for i, u in enumerate((job.get("brand") or {}).get("pictures") or []):
        f = work / "pictures" / f"{i}{pathlib.Path(u.split('?')[0]).suffix or '.png'}"
        f.parent.mkdir(exist_ok=True)
        if not f.exists():
            with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "engine"}), timeout=60) as r:
                f.write_bytes(r.read())
        pics.append(f.as_uri())
    if pics:
        job["brand"]["pictures"] = pics; (work / "job.json").write_text(json.dumps(job))
    return work


def main(mode, what, folder=None):
    if mode == "job":
        if not (os.environ.get("HUB_URL") and os.environ.get("HUB_KEY")):
            print("::error::HUB_URL and HUB_KEY are not set in this repository's Actions secrets"); sys.exit(1)
        hub = Hub(what)
        try:
            job = hub.call("job")
            work = prepare("work", job)
            files, info, warn, cover = make(work, job, lambda s: hub.tell(step=s))
            print("handing over")
            hub.deliver({**{f"video_{k}": f for k, f in files.items()}, "cover": cover}, {"info": info, "warnings": warn})
            print("done")
        except Exception as e:                       # noqa: BLE001 - the reason must reach the hub, not the log
            hub.tell(failed=(str(e) if isinstance(e, Problem) else f"{type(e).__name__}: {e}")[:1500])
            print("failed; the hub has the reason"); sys.exit(1)
        return
    job = json.loads(pathlib.Path(what).read_text())
    work = prepare(folder, job)
    try:
        if mode == "local":
            print(json.dumps(make(work, job), indent=1)); return
        from . import voice
        (work / "voice.json").write_text(json.dumps(voice.guess(job)))
        node("film.js", work, env={"FILM_STRIDE": "6"})
        name = next((s["only"] for s in job["scenes"] if s.get("only")), "main")
        shutil.rmtree(work / "out", ignore_errors=True)
        node("render.js", work, name, "sheet")
        tall = job["kind"] == "reel"; stills = sorted(work.glob("out/s*.jpg")); cols, per = (6, 12) if tall else (3, 12)
        for n in range(0, len(stills), per):
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-start_number", str(n), "-i", f"{work}/out/s%03d.jpg", "-vf", f"scale={330 if tall else 640}:-1,tile={cols}x{per // cols}", "-frames:v", "1", f"{work}/sheet{n // per + 1}.jpg"], check=True)
        print(f"ok, {round(json.loads((work / 'out' / f'{name}.json').read_text())['end'])} seconds; look at {work}/sheet*.jpg and {work}/out/{name}.jpg")
    except Problem as e:
        print("PROBLEM:", e); sys.exit(1)


if __name__ == "__main__":
    main(*sys.argv[1:])
