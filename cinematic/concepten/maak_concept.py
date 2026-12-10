"""AYB concept-film: Kling-clip (probleem -> omslag -> oplossing) + grote leesbare tekst per fase + eindtekst + eindframe. Geen stem.
Gebruik: python3 maak_concept.py kling.mp4 concept.json eindframe.mp4 uit.mp4
concept.json: {"teksten": [[t0, t1, "regel1|regel2", "wit"/"goud"], ...], "omslag": 9.0, "eind": ["You work.", "Your agent", "takes it over."], "staart": 3.5}"""
import sys, os, json, subprocess, wave, math, numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
W, H, FPS, SR = 1080, 1920, 30, 48000
GOLD, GLOW = (201, 162, 74), (240, 205, 130)
kling, cj, eind, uit = sys.argv[1:5]; C = json.load(open(cj))
def tf(sz, w="Black"):
    for p in (f"/usr/share/fonts/opentype/inter/Inter-{w}.otf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf"):
        try: return ImageFont.truetype(p, sz)
        except OSError: pass
    return ImageFont.load_default()
fT, fE = tf(84), tf(116)
kd = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", kling]))
STAART = float(C.get("staart", 3.5)); dur = kd + STAART; N = int(dur * FPS); OMS = float(C.get("omslag", kd / 2))
def tekstlaag(im, regels, y0, fo, kleur, k, dy=0):
    if k <= 0.01: return im
    S = Image.new("RGBA", (W, H), (0, 0, 0, 0)); L = Image.new("RGBA", (W, H), (0, 0, 0, 0)); ds, dl = ImageDraw.Draw(S), ImageDraw.Draw(L)
    lh = int(fo.size * 1.12)
    for i, r in enumerate(regels):
        xy = (W // 2, y0 + i * lh + dy)
        ds.text(xy, r, font=fo, fill=(0, 0, 0, int(220 * k)), anchor="mm", stroke_width=8, stroke_fill=(0, 0, 0, int(220 * k)))
        dl.text(xy, r, font=fo, fill=kleur + (int(255 * k),), anchor="mm")
    im = Image.alpha_composite(im.convert("RGBA"), S.filter(ImageFilter.GaussianBlur(12)))
    return Image.alpha_composite(im, L).convert("RGB")
def scrim(im, k, y0, y1, al=120):
    ys = np.arange(H); col = np.clip(np.minimum((ys - y0) / 160, (y1 - ys) / 160), 0, 1) * al * k
    A = np.repeat(col[:, None], W, 1).astype(np.uint8)
    return Image.alpha_composite(im.convert("RGBA"), Image.fromarray(np.dstack([np.zeros((H, W, 3), np.uint8), A]), "RGBA")).convert("RGB")
VF = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}"
# clip + vertraagd laatste stuk (rustig einde onder de eindtekst)
src = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", kling, "-filter_complex",
    f"[0:v]{VF},fps={FPS},split[a][b];[b]trim=start={kd-1.5},setpts=PTS-STARTPTS,setpts={(STAART+0.3)/1.5:.3f}*PTS,fps={FPS}[c];[a][c]concat=n=2:v=1:a=0",
    "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
yy, xx = np.mgrid[0:H, 0:W]; vig = (1 - 0.3 * (((xx - W/2) / (W/2)) ** 2 + ((yy - H/2) / (H/2)) ** 2).clip(0, 1.4) / 1.4)[..., None]
nr = np.random.default_rng(1); laatste = None; TE = kd - 0.3
out = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-crf", "17", "-pix_fmt", "yuv420p", "_v.mkv"], stdin=subprocess.PIPE)
for f in range(N):
    t = f / FPS; raw = src.stdout.read(W * H * 3)
    if len(raw) == W * H * 3: laatste = raw
    a = np.frombuffer(laatste, np.uint8).reshape(H, W, 3).astype(float) * vig + nr.normal(0, 2.5, (H // 2, W // 2, 1)).repeat(2, 0).repeat(2, 1)
    im = Image.fromarray(a.clip(0, 255).astype(np.uint8))
    for t0, t1, tx, kl in C["teksten"]:
        if t0 - 0.05 <= t < t1 + 0.4:
            k = min(1, (t - t0) / 0.35, max(0, (t1 + 0.35 - t) / 0.35)); k = max(0, k); rg = tx.split("|")
            y0 = 560 - (len(rg) - 1) * 45
            im = scrim(im, k, y0 - 200, y0 + len(rg) * 95 + 120)
            im = tekstlaag(im, rg, y0, fT, GLOW if kl == "goud" else (255, 255, 255), k, int(25 * (1 - min(1, (t - t0) / 0.35))))
    if OMS <= t < OMS + 0.2: im = Image.blend(im, Image.new("RGB", (W, H), (255, 225, 160)), 0.5 * (1 - (t - OMS) / 0.2))
    if t >= TE:
        tl = t - TE; k1 = min(1, tl / 0.4); k2 = min(1, max(0, (tl - 0.9) / 0.4)); E = C.get("eind", ["You work.", "Your agent", "takes it over."])
        im = Image.alpha_composite(im.convert("RGBA"), Image.new("RGBA", (W, H), (0, 0, 0, int(165 * k1)))).convert("RGB")
        im = tekstlaag(im, E[:1], 820, fE, (255, 255, 255), k1); im = tekstlaag(im, E[1:], 960, fE, GLOW, k2)
    if f >= N - 12: im = Image.blend(im, Image.new("RGB", (W, H)), (f - (N - 12)) / 12)
    out.stdin.write(im.tobytes())
out.stdin.close(); out.wait(); src.kill()
# geluid: donkere drone in probleemfase, whoosh + klokjes bij omslag, warme pad daarna, pings bij elke tekst
n = int(dur * SR); t = np.arange(n) / SR; r = np.random.default_rng(3)
amb = np.convolve(r.standard_normal(n), np.ones(80) / 80, "same"); amb = 0.10 * amb / (np.abs(amb).max() + 1e-9)
drone = 0.05 * (np.sin(2 * np.pi * 55 * t) + 0.5 * np.sin(2 * np.pi * 82.4 * t + np.sin(t * 0.5))) * np.clip(t / 2, 0, 1) * np.clip((OMS - t) / 0.4, 0, 1)
drone *= 1 + 0.6 * np.clip((t - OMS * 0.5) / (OMS * 0.5), 0, 1)
fx = np.zeros(n)
i0 = int((OMS - 0.4) * SR); m = np.arange(int(0.9 * SR)); sw = np.convolve(r.standard_normal(len(m)), [1, -1], "same"); fx[i0:i0 + len(m)] += 0.15 * sw * np.sin(np.pi * m / len(m)) ** 2
for k, f0 in enumerate((523.3, 659.3, 784.0)):
    i0 = int((OMS + k * 0.12) * SR); m = np.arange(int(1.2 * SR)); fx[i0:i0 + len(m)] += 0.08 * np.sin(2 * np.pi * f0 * m / SR) * np.exp(-m / SR * 3)
for t0, _, _, kl in C["teksten"]:
    i0 = int(t0 * SR); m = np.arange(int(0.25 * SR)); fx[i0:i0 + len(m)] += 0.04 * np.sin(2 * np.pi * (1046 if kl == "goud" else 698) * m / SR) * np.exp(-m / SR * 14)
pad = sum(a * np.sin(2 * np.pi * f0 * t) for f0, a in ((110, 1), (164.8, .7), (220, .5), (277.2, .35), (329.6, .3)))
pad *= 0.045 * np.clip((t - OMS) / 1.5, 0, 1) * np.clip((dur - t) / 1.2, 0, 1)
mix = amb * np.clip(1 - (t - OMS) / 1.0, 0.4, 1) + drone + fx + pad; mix /= max(1, np.abs(mix).max() / 0.95)
with wave.open("_mix.wav", "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.stack([mix, mix], 1) * 32767).astype("<i2").tobytes())
subprocess.check_call(["ffmpeg", "-y", "-loglevel", "error", "-i", "_v.mkv", "-i", "_mix.wav", "-i", eind, "-filter_complex",
    "[0:v][1:a][2:v][2:a]concat=n=2:v=1:a=1[v][a0];[a0]loudnorm=I=-16:TP=-1.5:LRA=11[a]", "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-maxrate", "3200k", "-bufsize", "3200k", "-g", "60", "-keyint_min", "60", "-sc_threshold", "0", "-x264-params", "open-gop=0",
    "-pix_fmt", "yuv420p", "-profile:v", "high", "-r", "30", "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2", "-map_metadata", "-1", "-movflags", "+faststart", "-use_editlist", "0", uit])
print("klaar:", uit)
