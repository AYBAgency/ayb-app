"""AYB-agentstem (vaste keuze van Boss, 8 dec 2026).
Stem: libritts_r speaker 805. Naam AYB = versie 3 "AY - WHY - BEE": rustig, elke letter apart met nadruk.
Gebruik: python spreek.py "Tekst met AYB" uitvoer.wav [pauze_tussen_zinnen_sec]
"""
import sys, os, re, wave, numpy as np
from piper import PiperVoice, SynthesisConfig
HERE=os.path.dirname(os.path.abspath(__file__))
MODEL=os.path.join(HERE,'..','en_US-libritts_r-medium','en_US-libritts_r-medium.onnx')
SPK=805
ZIN=SynthesisConfig(speaker_id=SPK,length_scale=1.12,noise_scale=0.75,noise_w_scale=0.9)
NAAM=SynthesisConfig(speaker_id=SPK,length_scale=1.5,noise_scale=0.667,noise_w_scale=0.8)
def stil(sec,sr): return np.zeros(int(sec*sr),dtype=np.float32)
def synth(v,text,cfg): 
    ch=[c.audio_float_array for c in v.synthesize(text,cfg)]
    return np.concatenate(ch) if ch else np.zeros(0,dtype=np.float32)
def naam(v,sr):
    parts=[]
    for i,l in enumerate(["Ay.","Why.","Bee."]):
        if i: parts.append(stil(0.35,sr))
        parts.append(synth(v,l,NAAM))
    return np.concatenate(parts)
def main():
    text=sys.argv[1]; out=sys.argv[2]; pauze=float(sys.argv[3]) if len(sys.argv)>3 else 0.5
    v=PiperVoice.load(MODEL); sr=v.config.sample_rate
    zinnen=[z for z in re.split(r'(?<=[.!?])\s+',text.strip()) if z]
    audio=[]
    for zi,z in enumerate(zinnen):
        if zi: audio.append(stil(pauze,sr))
        stukken=re.split(r'\bAYB\b',z)
        for si,s in enumerate(stukken):
            if si:
                audio.append(stil(0.15,sr)); audio.append(naam(v,sr)); audio.append(stil(0.15,sr))
            s=s.strip(" ,")
            if re.search(r'\w',s): audio.append(synth(v,s,ZIN))
    a=np.concatenate(audio); a=np.clip(a,-1,1)
    with wave.open(out,'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((a*32767).astype(np.int16).tobytes())
main()
