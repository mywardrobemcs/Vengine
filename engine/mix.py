"""The voice at an even level, with small touch sounds. No music."""
import json, sys
from math import gcd
import numpy as np, soundfile as sf
from scipy.signal import resample_poly

SR = 48000
T = lambda d: np.arange(int(d * SR)) / SR


def sounds(rng):
    t = T(.05); click = np.sin(2 * np.pi * 1900 * t) * np.exp(-t * 420) + rng.normal(0, .5, len(t)) * np.exp(-t * 900)
    t = T(.12); pop = np.sin(2 * np.pi * (420 * t + 1500 * t * t)) * np.exp(-t * 34) * np.minimum(1, t * 600)
    t = T(.16); soft = np.convolve(rng.normal(0, 1, len(t)), np.ones(9) / 9, "same") * np.sin(np.pi * t / .16) ** 2
    t = T(.42); w = rng.normal(0, 1, len(t)); whoosh = np.zeros_like(w); y = 0
    for i in range(len(w)):
        y += (.02 + .16 * np.sin(np.pi * t[i] / .42) ** 2) * (w[i] - y); whoosh[i] = y
    whoosh *= np.sin(np.pi * t / .42) ** 2
    return {"click": click * .10, "pop": pop * .08, "soft": soft * .05, "whoosh": whoosh * .14}


def mix(work, variant):
    info = json.load(open(f"{work}/out/{variant}.json"))
    n = int((info["end"] + .05) * SR); x = np.zeros(n); fx = sounds(np.random.default_rng(3))

    def put(a, t):
        i = int(max(0, t) * SR); a = a[:max(0, n - i)]; x[i:i + len(a)] += a
    for key, t in info["says"]:
        a, sr = sf.read(f"{work}/voice/{key}.wav"); a = a if a.ndim == 1 else a.mean(1)
        g = gcd(SR, sr); a = resample_poly(a, SR // g, sr // g); loud = a[np.abs(a) > .01]
        put(a * .11 / (np.sqrt((loud ** 2).mean()) if len(loud) else 1), t)
    for k, t in info["sfx"]:
        put(fx[k], t)
    x = np.tanh(x * 1.15) / 1.15
    sf.write(f"{work}/out/{variant}.wav", x / max(1, np.abs(x).max() / .95), SR)


if __name__ == "__main__":
    mix(sys.argv[1], sys.argv[2])
