"""AYB Golden Hour v2: Kling-clip (dakdekker aan het werk, gsm trilt) + vallende meldingen + stem 805 + gouden golflijn + eindframe.
Gebruik: python3 maak_kling_meldingen.py kling.mp4 stem.wav eindframe.mp4 uit.mp4"""
import sys, subprocess, wave, math, random, numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
W, H, FPS, SR = 1080, 1920, 30, 48000
GOLD, GLOW, NAVY = (201, 162, 74), (240, 205, 130), (8, 13, 24)
kling, stem, eind, uit = sys.argv[1:5]
import os
T_VAL, T_WEG, T_KLING = (float(os.environ.get(k, d)) for k, d in (("T_VAL", 5.6), ("T_WEG", 8.6), ("T_KLING", 10.0)))
def font(sz, bold=False):
    for p in (["/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"] if bold else
              ["/System/Library/Fonts/Supplemental/Arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]):
        try: return ImageFont.truetype(p, sz)
        except OSError: pass
    return ImageFont.load_default()
fT, fS = font(40, True), font(34)
MEL = [("Missed call", "Customer · 5 calls"), ("New lead", "Website form"), ("Text message", "Are you coming?"), ("Missed call", "Wholesaler"), ("Email", "Quote follow-up"), ("Reminder", "Send invoices"),("Missed call", "Client · 3 calls"), ("New quote request", "Roof repair, urgent"), ("Invoice 214", "Payment overdue"),
       ("WhatsApp", "Can you come today?"), ("Missed call", "Supplier"), ("Email", "Where is my quote?"), ("Calendar", "2 jobs at 9:00"),
       ("Voicemail", "New message (0:42)"), ("Missed call", "Unknown number")]
if os.environ.get("MELDINGEN_JSON"):   # eigen meldingen per vakman (vakmannen/*.json)
    import json
    MEL = [tuple(m) for m in json.load(open(os.environ["MELDINGEN_JSON"], encoding="utf-8"))["meldingen"]]
def kaart(ti, te):
    k = Image.new("RGBA", (760, 150), (0, 0, 0, 0)); d = ImageDraw.Draw(k)
    d.rounded_rectangle([0, 0, 759, 149], 34, fill=NAVY + (215,), outline=GOLD + (230,), width=3)
    d.ellipse([28, 45, 88, 105], fill=GOLD); d.text((58, 75), "!", font=fT, fill=NAVY, anchor="mm")
    d.text((112, 30), ti, font=fT, fill=(255, 255, 255)); d.text((112, 82), te, font=fS, fill=GLOW); return k
rng = random.Random(5)
N_MEL = int(os.environ.get("MELDINGEN", 10)); STAP = min(0.27, (T_WEG - T_VAL - 0.5) / N_MEL)
vallers = [(rng.uniform(-60, W - 700), T_VAL + i * STAP, rng.uniform(-16, 16), kaart(*MEL[i % len(MEL)])) for i in range(N_MEL)]
with wave.open(stem) as w: v = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(float) / 32768
dur = len(v) / SR; N = int(dur * FPS)
hop = SR // FPS; rms = np.array([np.sqrt(np.mean(v[i*hop:(i+1)*hop] ** 2)) for i in range(N)]); rms = np.convolve(rms / (rms.max() + 1e-9), np.ones(4) / 4, "same")
def golflijn(im, t, amp, k):
    if k < 0.02: return im
    L = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(L); pts = []
    for i in range(160):
        u = i / 159; env = math.sin(math.pi * u) ** 1.6
        pts.append((140 + 800 * u, 1690 + (3 + 55 * amp) * env * math.sin(u * 24 + t * 8) * (0.6 + 0.4 * math.sin(u * 6 - t * 4))))
    d.line(pts, fill=GOLD + (int(170 * k),), width=10, joint="curve"); L = L.filter(ImageFilter.GaussianBlur(7))
    d = ImageDraw.Draw(L); d.line(pts, fill=GLOW + (int(255 * k),), width=3, joint="curve")
    return Image.alpha_composite(im.convert("RGBA"), L).convert("RGB")
def bron(args):
    return subprocess.Popen(["ffmpeg", "-loglevel", "error"] + args + ["-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
VF = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}"
kd = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", kling])); T_KLING = min(T_KLING, kd)
s1 = bron(["-i", kling, "-t", f"{T_KLING}", "-vf", VF + f",fps={FPS}"])
traag = float(os.environ.get("TRAAG", 2.5)); s2 = bron(["-ss", f"{max(0, T_KLING - traag)}", "-i", kling, "-vf", VF + f",setpts={(dur - T_KLING) / traag + 0.05:.3f}*PTS,fps={FPS}"])
yy, xx = np.mgrid[0:H, 0:W]; vig = (1 - 0.3 * (((xx - W/2) / (W/2)) ** 2 + ((yy - H/2) / (H/2)) ** 2).clip(0, 1.4) / 1.4)[..., None]
nr = np.random.default_rng(1); laatste = None
out = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-crf", "17", "-pix_fmt", "yuv420p", "_v.mkv"], stdin=subprocess.PIPE)
for f in range(N):
    t = f / FPS; s = s1 if t < T_KLING else s2
    raw = s.stdout.read(W * H * 3)
    if len(raw) == W * H * 3: laatste = raw
    a = np.frombuffer(laatste, np.uint8).reshape(H, W, 3).astype(float) * vig + nr.normal(0, 2.5, (H // 2, W // 2, 1)).repeat(2, 0).repeat(2, 1)
    im = Image.fromarray(a.clip(0, 255).astype(np.uint8))
    if T_VAL <= t < T_WEG + 0.8:   # meldingen vallen op hem, stapelen, vliegen weg bij AYB
        ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        for j, (x, t0, rot, k) in enumerate(vallers):
            if t < t0: continue
            dt = t - t0; bodem = max(260, 1350 - (j // 3) * 70); y = min(-170 + 0.5 * 4800 * dt * dt, bodem)
            if t > T_WEG:
                e = t - T_WEG; ang = math.atan2(y - 960, x + 380 - 540); x += math.cos(ang) * 5200 * e * e; y += math.sin(ang) * 5200 * e * e
            kk = k.rotate(rot if y >= bodem else rot * 0.4, expand=True, resample=Image.BICUBIC); ov.paste(kk, (int(x), int(y)), kk)
        im.paste(ov, (0, 0), ov)
        if T_VAL + 0.8 < t < T_WEG: sh = int(6 * math.sin(t * 55)); im = im.transform((W, H), Image.AFFINE, (1, 0, sh, 0, 1, -sh // 2))
    if T_WEG <= t < T_WEG + 0.18: im = Image.blend(im, Image.new("RGB", (W, H), (255, 225, 160)), 0.55 * (1 - (t - T_WEG) / 0.18))
    im = golflijn(im, t, float(rms[f]), min(1.0, max(0.0, (t - T_WEG) / 0.5)))
    if f >= N - 12: im = Image.blend(im, Image.new("RGB", (W, H)), (f - (N - 12)) / 12)
    out.stdin.write(im.tobytes())
out.stdin.close(); out.wait(); s1.kill(); s2.kill()
# geluid: wind, gsm trilt + rinkelt (vanaf 2.5 s), pings bij meldingen, gouden 'whoosh' bij AYB, zachte muziek na AYB, stem
n = len(v); t = np.arange(n) / SR; r = np.random.default_rng(3)
wind = np.convolve(r.standard_normal(n), np.ones(60) / 60, "same"); wind = 0.12 * wind / (np.abs(wind).max() + 1e-9) * (0.7 + 0.3 * np.sin(t * 0.7))
fx = np.zeros(n)
for b0 in np.arange(2.5, T_WEG, 1.1):   # trillen
    m = (t > b0) & (t < b0 + 0.5); fx[m] += 0.13 * np.sign(np.sin(2 * np.pi * 160 * t[m])) * np.sin(np.pi * (t[m] - b0) / 0.5)
for b0 in np.arange(3.8, T_WEG, 2.0):   # beltoon
    for k in range(2):
        m = (t > b0 + k * 0.22) & (t < b0 + k * 0.22 + 0.18); fx[m] += 0.09 * (np.sin(2 * np.pi * 1320 * t[m]) + 0.6 * np.sin(2 * np.pi * 1760 * t[m]))
for x, t0, _, _ in vallers:   # ping bij landen
    i0 = int((t0 + 0.27) * SR); m = np.arange(int(0.25 * SR)); fx[i0:i0 + len(m)] += 0.07 * np.sin(2 * np.pi * 1568 * m / SR) * np.exp(-m / SR * 14)
i0 = int((T_WEG - 0.3) * SR); m = np.arange(int(0.9 * SR)); sw = np.convolve(r.standard_normal(len(m)), [1, -1], "same")
fx[i0:i0 + len(m)] += 0.15 * sw * np.sin(np.pi * m / len(m)) ** 2
for k, f0 in enumerate((523.3, 659.3, 784.0)):   # AYB-klokjes
    i0 = int((T_WEG + k * 0.12) * SR); m = np.arange(int(1.2 * SR)); fx[i0:i0 + len(m)] += 0.08 * np.sin(2 * np.pi * f0 * m / SR) * np.exp(-m / SR * 3)
pad = sum(a * np.sin(2 * np.pi * f0 * t) for f0, a in ((110, 1), (164.8, .7), (220, .5), (277.2, .35), (329.6, .3)))
pad *= 0.04 * np.clip((t - T_WEG) / 1.5, 0, 1) * np.clip((dur - t) / 1.2, 0, 1)
duck = 1 - 0.45 * np.convolve((np.abs(v) > 0.02).astype(float), np.ones(SR // 4) / (SR // 4), "same")
stil = np.clip(1 - (t - T_WEG) / 0.6, 0.35, 1)   # wind zakt weg als AYB rust brengt
mix = wind * stil * duck + fx + pad * duck + v * 0.95; mix /= max(1, np.abs(mix).max() / 0.95)
with wave.open("_mix.wav", "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.stack([mix, mix], 1) * 32767).astype("<i2").tobytes())
subprocess.check_call(["ffmpeg", "-y", "-loglevel", "error", "-i", "_v.mkv", "-i", "_mix.wav", "-i", eind, "-filter_complex",
    "[0:v][1:a][2:v][2:a]concat=n=2:v=1:a=1[v][a0];[a0]loudnorm=I=-16:TP=-1.5:LRA=11[a]", "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-maxrate", "3200k", "-bufsize", "3200k", "-g", "60", "-keyint_min", "60", "-sc_threshold", "0", "-x264-params", "open-gop=0",
    "-pix_fmt", "yuv420p", "-profile:v", "high", "-r", "30", "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2", "-map_metadata", "-1", "-movflags", "+faststart", "-use_editlist", "0", uit])
print("klaar:", uit)
