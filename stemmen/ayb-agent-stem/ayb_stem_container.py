"""Vaste stem AYB AI-agent: libritts_r speaker 805, AYB = AY-WHY-BEE (eɪ waɪ biː), zin per zin met menselijke pauzes."""
import re, wave, subprocess, numpy as np
from piper import PiperVoice
from piper.config import SynthesisConfig
MODEL = "/tmp/w/stemmen/en_US-libritts_r-medium/en_US-libritts_r-medium.onnx"
AYB = "[[ ˈeɪ wˈaɪ bˈiː ]]"
_v = None
def spreek(tekst, uit, sid=805, tempo=1.15, lead=0.6, tail=1.0, seed=7):
    global _v
    _v = _v or PiperVoice.load(MODEL)
    rnd = np.random.default_rng(seed)
    zinnen = [z.strip() for z in re.split(r'(?<=[.!?])\s+', tekst) if z.strip()]
    sr = None; stukken = [np.zeros(1, np.int16)]
    for i, z in enumerate(zinnen):
        z2 = re.sub(r'\bAYB\b', AYB, z)
        kort = len(z.split()) <= 3
        cfg = SynthesisConfig(speaker_id=sid, length_scale=tempo * (1.08 if kort else 1.0) * rnd.uniform(0.97, 1.03),
                              noise_scale=0.72, noise_w_scale=0.9)
        ch = list(_v.synthesize(z2, syn_config=cfg)); sr = ch[0].sample_rate
        stukken.append(np.concatenate([c.audio_int16_array for c in ch]))
        if i < len(zinnen) - 1:
            p = (0.75 if kort else 0.5) + rnd.uniform(0, 0.2)
            stukken.append(np.zeros(int(p * sr), np.int16))
    a = np.concatenate(stukken); raw = uit + ".raw.wav"
    with wave.open(raw, "wb") as f: f.setnchannels(1); f.setsampwidth(2); f.setframerate(sr); f.writeframes(a.tobytes())
    subprocess.run(["ffmpeg","-y","-loglevel","error","-i",raw,"-af",
        f"highpass=f=70,equalizer=f=180:t=q:w=1:g=2,acompressor=threshold=-20dB:ratio=2.5:attack=10:release=200,aecho=0.8:0.6:28:0.12,adelay={int(lead*1000)},apad=pad_dur={tail}",
        "-ar","48000","-ac","1",uit], check=True)
    return uit
