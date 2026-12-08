#!/bin/zsh
# Gebruik: ./spreek.sh "Tekst met AYB erin" uitvoer.m4a [pauze_tussen_zinnen_in_sec]
# Vaste AYB-agentstem: libritts_r speaker 805.
# "AYB" wordt uitgesproken als "AY - WHY - Be" (klanken: aI waI bi:, eye-why-bee).
# Menselijker: pauze tussen zinnen (standaard 0.5 s) en meer natuurlijke variatie in toon en tempo.
PIPER="${PIPER:-piper}"
MODEL="$(dirname $0)/../en_US-libritts_r-medium/en_US-libritts_r-medium.onnx"
PAUZE="${3:-0.5}"
TXT=$(print -r -- "$1" | sed -E 's/[[:<:]]AYB[[:>:]]/Ay, Why, Bee/g')
TMP=$(mktemp -t ayb).wav
print -r -- "$TXT" | "$PIPER" -m "$MODEL" -s 805 --length-scale 1.12 --noise-scale 0.75 --noise-w-scale 0.9 --sentence-silence "$PAUZE" -f "$TMP" 2>/dev/null
afconvert -f m4af -d aac "$TMP" "$2" && rm -f "$TMP"
