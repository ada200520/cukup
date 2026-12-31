"""Adds the sound to the film: the narrator, the pencil, the stamp, and a small tune. Everything here is made by this file or by the voice model, so there are no rights to clear.
Run: .venv/bin/python entry/video/sound.py film.mp4   (needs film.json from make.mjs and entry/video/voice/*.wav)"""
import hashlib, json, subprocess, sys
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt
SR = 48000
film = Path(sys.argv[1]); info = json.loads(film.with_suffix('.json').read_text()); voices = Path(__file__).parent / 'voice'
N = int((info['end'] + .05) * SR); rng = np.random.default_rng(7)
def bus(): return np.zeros(N + SR * 4)
def put(b, x, t, g=1.0):
    i = int(t * SR)
    if 0 <= i < N: b[i:i + len(x)] += x[:len(b) - i] * g
def band(x, lo, hi): return sosfilt(butter(2, [lo, hi], 'band', fs=SR, output='sos'), x)
def env(n, a, d): t = np.arange(n) / SR; return np.minimum(1, t / a) * np.exp(-t / d)

# ---------- voice
voice, missing = bus(), []
for c in info['cues']:
    f = voices / f"{hashlib.sha1(c['voice'].encode()).hexdigest()[:10]}.wav"
    if not f.exists(): missing.append(c['voice']); continue
    sr, x = wavfile.read(f); x = x.astype(float) / (np.iinfo(x.dtype).max if x.dtype.kind == 'i' else 1); x = x if x.ndim == 1 else x.mean(1)
    if sr != SR: g = np.gcd(sr, SR); x = resample_poly(x, SR // g, sr // g)
    x = sosfilt(butter(2, 75, 'high', fs=SR, output='sos'), x); put(voice, x, c['start'] + .22)
if missing: print('No recording for:', *missing, sep='\n  ')

# ---------- what happens on screen
fx = bus(); rung, last_tick = 0, -9.
def pencil(sec):
    n = int(max(.05, sec) * SR); hand = np.interp(np.arange(n), np.linspace(0, n, max(3, int(sec * 13))), rng.uniform(.35, 1, max(3, int(sec * 13)))); edge = np.minimum(1, np.minimum(np.arange(n), n - np.arange(n)) / (.012 * SR))
    return (band(rng.normal(size=n), 1800, 6500) + .5 * band(rng.normal(size=n), 500, 1300)) * hand * edge * .055
def tap(): n = int(.09 * SR); t = np.arange(n) / SR; return (np.sin(2 * np.pi * 950 * t) * np.exp(-t / .008) + .5 * np.sin(2 * np.pi * 420 * t) * np.exp(-t / .02)) * .12
def stamp(): n = int(.5 * SR); t = np.arange(n) / SR; return (np.sin(2 * np.pi * (105 * t - 60 * t * t)) * np.exp(-t / .07) * .5 + band(rng.normal(size=n), 300, 2500) * np.exp(-t / .025) * .35)
def tick(p): n = int(.05 * SR); t = np.arange(n) / SR; return np.sin(2 * np.pi * 1300 * p * t) * np.exp(-t / .006) * .1
def shimmer(): return sum(np.concatenate([np.zeros(int(i * .07 * SR)), (lambda t: np.sin(2 * np.pi * f * t) * np.exp(-t / .35) * np.minimum(1, t / .004))(np.arange(int((1.4 - i * .07) * SR)) / SR)])[:int(1.1 * SR)] for i, f in enumerate((1047, 1319, 1568))) * .035
def snap(): n = int(.12 * SR); return band(rng.normal(size=n), 1500, 7000) * env(n, .0005, .012) * .5
def sweep(sec): n = int(sec * SR); u = np.linspace(0, 1, n); return (band(rng.normal(size=n), 400, 1500) * (1 - u) + band(rng.normal(size=n), 1500, 5000) * u) * np.sin(np.pi * u) ** 2 * .09
def pluck(midi, sec=2.4, soft=.5):
    f = 440 * 2 ** ((midi - 69) / 12); p = SR / f; n = int(sec * SR); k = int(p); x = rng.uniform(-1, 1, k); x = sosfilt(butter(1, 900 + 2200 * soft, fs=SR, output='sos'), np.tile(x, 3))[-k:]; y = np.zeros(n); y[:k] = x; damp = .5 ** (1 / (f * .9))
    for i in range(k, n, k): m = min(k, n - i); a = y[i - k:i]; b = np.concatenate([[y[i - k - 1] if i > k else 0], a[:-1]]); y[i:i + m] = (damp * (.5 * a + .5 * b))[:m]
    return y * env(n, .002, .9)
cache = {}
def note(m, s=.5): return cache.setdefault((m, s), pluck(m, soft=s))
for s in sorted(info['sounds'], key=lambda x: x['t']):
    t, k = s['t'], s['type']
    if k == 'pen': put(fx, pencil(s['end'] - t), t)
    elif k == 'tap': put(fx, tap(), t, .5 if s.get('soft') else 1)
    elif k == 'stamp': put(fx, stamp(), t + .12, .45 if s.get('soft') else 1)
    elif k == 'tick': rung = rung + 1 if t - last_tick < .4 else 0; last_tick = t; put(fx, tick(.8 + .025 * min(rung, 40)), t)  # a run of ticks climbs, so a number can be heard as well as seen
    elif k == 'crate': put(fx, snap(), t); put(fx, stamp(), t + .02, .5); [put(fx, stamp(), t + d, .22) for d in (.35, .55, .85, 1.05)]
    elif k == 'smile': put(fx, shimmer(), t, .5)
    elif k == 'rise': [put(fx, note(m, .4), t + .5 + i * .11, .16) for i, m in enumerate(((60, 64), (62, 67), (64, 67, 72))[s['n']])]
    elif k == 'ink': put(fx, pencil(s['end'] - t) * 1.2, t); put(fx, shimmer(), s['end'] - .15)
    elif k == 'word': put(fx, pencil(.9), t + .5)
    elif k == 'off': [put(fx, snap(), t + .25 + d) for d in (0, .16, .32)]; put(fx, sweep(.8), t + .55)
    elif k == 'pour': [put(fx, tick(.8 + .5 * u), t + (s['end'] - t) * u, .55) for u in np.linspace(0, 1, int((s['end'] - t) * 11))]
    elif k == 'robot': [put(fx, tap(), t + d * .32, .7) for d in range(5)]

# ---------- a small tune: plucked strings, four chords, one bar each. It thins out under the numbers.
CH = [(48, (60, 64, 67, 72)), (43, (59, 62, 67, 74)), (45, (60, 64, 69, 72)), (41, (57, 60, 65, 72))]; BAR = 60 / 82 * 4; music = bus()
calm = [(c['start'], c['end']) for c in info['cues'] if any(w in c['voice'] for w in ('simulated tests', 'are paid in full', 'no real donors', 'had never seen'))]
bar = 0
while bar * BAR < info['end'] - 4.5:
    t0 = bar * BAR; root, up = CH[bar % 4]; thin = any(a < t0 + BAR / 2 < b for a, b in calm); put(music, note(root, .2), t0, .9)
    for i, (k, g) in enumerate([(0, .5), (2, .38), (1, .4), (3, .5), (2, .34), (1, .38), (3, .34), (2, .3)]):
        if thin and i % 4: continue
        if bar % 8 == 7 and i > 5: k = 1
        put(music, note(up[k]), t0 + i * BAR / 8 + rng.normal(0, .006), g * rng.uniform(.85, 1.1))
    bar += 1
for i, m in enumerate((48, 60, 64, 67, 72, 76)): put(music, note(m, .4), info['end'] - 4.2 + i * .075, .8)
def pad(notes, sec):  # a warm held chord: soft overtones that open slowly and stay to the last picture
    n = int(sec * SR); t = np.arange(n) / SR; u = np.minimum(1, t / 1.3) ** 1.5
    return sum(np.sin(2 * np.pi * 440 * 2 ** ((m - 69) / 12) * h * d * t) / h ** 2 for m in notes for h in (1, 2, 3) for d in (.9985, 1.0015)) * u * .02
put(music, pad((48, 55, 60, 64, 67), 5.2), info['end'] - 5)
# The tune comes forward in the first seconds, when the cone opens, and at the end.
lift = np.zeros(len(music)); sec = np.arange(len(music)) / SR
for s in info['sounds']:
    if s['type'] == 'off': o = s['t'] + 1; lift = np.maximum(lift, np.clip(np.minimum((sec - o + 1) / 1.2, (o + 4.5 - sec) / 2), 0, 1)); put(music, pad((53, 57, 60, 65, 69), 4) * np.linspace(1, 0, int(4 * SR)), o - .4)
lift = np.maximum(lift, np.clip((sec - info['end'] + 4.6) / 1.2, 0, 1)); lift = np.maximum(lift, np.clip((3.2 - sec) / 1.6, 0, 1)); music = music * 10 ** (5 * lift / 20)
room = rng.normal(size=int(1.6 * SR)) * np.exp(-np.arange(int(1.6 * SR)) / SR / .38); room = band(room, 250, 5000); room /= np.sqrt((room ** 2).sum()); music = music + .33 * fftconvolve(music, room)[:len(music)]

# ---------- mix: the tune steps back while somebody speaks
rms = lambda x: np.sqrt((x[np.abs(x) > 1e-4] ** 2).mean()) if (np.abs(x) > 1e-4).any() else 1
talk = fftconvolve((np.abs(voice) > .01).astype(float), np.ones(int(.4 * SR)) / int(.4 * SR), 'same')
duck = 1 - .55 * np.clip(talk * 2.5, 0, 1); level = lambda x, db: x * (10 ** (db / 20) / rms(x))
mix = (level(voice, -20) + level(music, -31) * duck + fx * .8)[:N]; fade = np.ones(N); k = int(.5 * SR); fade[-k:] = np.linspace(1, 0, k) ** 1.5; mix *= fade; mix = np.tanh(mix * 1.1) / 1.1
wav = film.with_suffix('.wav'); wavfile.write(wav, SR, (np.clip(mix, -1, 1) * 32767).astype(np.int16)); out = film.with_name(film.stem + '-sound.mp4')
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', str(film), '-i', str(wav), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', 'loudnorm=I=-15:TP=-2.5:LRA=9,volume=1.6dB,alimiter=limit=0.76:level=false', '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', str(out)], check=True); wav.unlink(); print(out)
