"""AYB Golden Hour: Kling-clip + stem 805 + dunne gouden golflijn + sfeergeluid + eindframe.
Gebruik: python3 maak_kling_video.py kling.mp4 stem.wav eindframe.mp4 uit.mp4
Nodig: ffmpeg, numpy, Pillow."""
import sys, subprocess, wave, math, numpy as np
from PIL import Image, ImageDraw, ImageFilter
W, H, FPS, SR = 1080, 1920, 30, 48000
GOLD, GLOW = (201, 162, 74), (240, 205, 130)
kling, stem, eind, uit = sys.argv[1:5]
dur = min(15.0, float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",kling])))
N = int(dur * FPS)
with wave.open(stem) as w: v = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(float) / 32768
v = np.pad(v, (0, max(0, int(dur * SR) - len(v))))[:int(dur * SR)]
hop = SR // FPS; rms = np.array([np.sqrt(np.mean(v[i*hop:(i+1)*hop] ** 2)) for i in range(N)])
rms = np.convolve(rms / (rms.max() + 1e-9), np.ones(4) / 4, "same")
aan = np.convolve((rms > 0.03).astype(float), np.ones(24) / 24, "same").clip(0, 1)   # golflijn fadet in/uit rond de stem
def golflijn(im, t, amp, k):
    if k < 0.02: return im
    L = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(L); cy = 1690; pts = []
    for i in range(160):
        u = i / 159; x = 140 + 800 * u; env = math.sin(math.pi * u) ** 1.6
        y = cy + (3 + 55 * amp) * env * math.sin(u * 24 + t * 8) * (0.6 + 0.4 * math.sin(u * 6 - t * 4)); pts.append((x, y))
    d.line(pts, fill=GOLD + (int(170 * k),), width=10, joint="curve"); L = L.filter(ImageFilter.GaussianBlur(7))
    d = ImageDraw.Draw(L); d.line(pts, fill=GLOW + (int(255 * k),), width=3, joint="curve")
    return Image.alpha_composite(im.convert("RGBA"), L).convert("RGB")
# vignet
yy, xx = np.mgrid[0:H, 0:W]; vig = (1 - 0.35 * (((xx - W/2) / (W/2)) ** 2 + ((yy - H/2) / (H/2)) ** 2).clip(0, 1.4) / 1.4)[..., None]
src = subprocess.Popen(["ffmpeg","-loglevel","error","-i",kling,"-t",f"{dur}","-vf",f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={FPS}","-f","rawvideo","-pix_fmt","rgb24","-"], stdout=subprocess.PIPE)
# audio: wind + trillende gsm + zachte pad + stem (muziek duikt onder de stem)
rng = np.random.default_rng(3); n = int(dur * SR); t = np.arange(n) / SR
wind = np.convolve(rng.standard_normal(n), np.ones(60) / 60, "same"); wind *= 0.05 * (0.7 + 0.3 * np.sin(t * 0.7)) / (np.abs(wind).max() + 1e-9) * 3
buzz = np.zeros(n)
for b0 in (0.9, 1.9, 2.9):
    m = (t > b0) & (t < b0 + 0.45); buzz[m] += 0.12 * np.sign(np.sin(2 * np.pi * 165 * t[m])) * np.sin(np.pi * (t[m] - b0) / 0.45)
buzz = np.convolve(buzz, np.ones(8) / 8, "same")
pad = np.zeros(n)
for f0, a in ((110, 1), (164.8, .7), (220, .5), (277.2, .35), (329.6, .3)):
    pad += a * np.sin(2 * np.pi * f0 * t + np.sin(t * 0.3) * 2)
pad *= 0.035 * np.clip((t - 3.5) / 2.5, 0, 1) * np.clip((dur - t) / 1.5, 0, 1)
duck = 1 - 0.45 * np.convolve((np.abs(v) > 0.02).astype(float), np.ones(SR // 4) / (SR // 4), "same")
mix = wind * duck + buzz + pad * duck + v * 0.95; mix /= max(1, np.abs(mix).max() / 0.95)
with wave.open("_mix.wav", "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.stack([mix, mix], 1) * 32767).astype("<i2").tobytes())
out = subprocess.Popen(["ffmpeg","-y","-loglevel","error","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","-","-i","_mix.wav","-shortest","-c:v","libx264","-crf","17","-pix_fmt","yuv420p","-c:a","pcm_s16le","_v.mkv"], stdin=subprocess.PIPE)
for f in range(N):
    raw = src.stdout.read(W * H * 3)
    if len(raw) < W * H * 3: break
    a = np.frombuffer(raw, np.uint8).reshape(H, W, 3).astype(float) * vig
    a += rng.normal(0, 2.5, (H // 2, W // 2, 1)).repeat(2, 0).repeat(2, 1)   # lichte filmkorrel
    im = Image.fromarray(a.clip(0, 255).astype(np.uint8))
    im = golflijn(im, f / FPS, float(rms[f]), float(aan[f]))
    if f >= N - 12: im = Image.blend(im, Image.new("RGB", (W, H)), (f - (N - 12)) / 12)   # fade naar zwart
    out.stdin.write(im.tobytes())
out.stdin.close(); out.wait(); src.wait()
subprocess.check_call(["ffmpeg","-y","-loglevel","error","-i","_v.mkv","-i",eind,"-filter_complex","[0:v][0:a][1:v][1:a]concat=n=2:v=1:a=1[v][a0];[a0]loudnorm=I=-16:TP=-1.5:LRA=11[a]","-map","[v]","-map","[a]",
    "-c:v","libx264","-preset","medium","-crf","20","-maxrate","3200k","-bufsize","3200k","-g","60","-keyint_min","60","-sc_threshold","0","-x264-params","open-gop=0","-pix_fmt","yuv420p","-profile:v","high","-r","30",
    "-c:a","aac","-b:a","128k","-ar","48000","-ac","2","-map_metadata","-1","-movflags","+faststart","-use_editlist","0",uit])
print("klaar:", uit)
