#!/bin/zsh
# Gebruik: ./spreek.sh "Tekst met AYB erin" uitvoer.m4a
# Vaste AYB-agentstem: libritts_r speaker 805, iets trager. "AYB" wordt uitgesproken als "AY - WHY - Be" (klanken: aɪ waɪ biː, zoals eye-why-bee).
PIPER="${PIPER:-piper}"
MODEL="$(dirname $0)/../en_US-libritts_r-medium/en_US-libritts_r-medium.onnx"
TXT=$(print -r -- "$1" | sed -E 's/[[:<:]]AYB[[:>:]]/Ay, Why, Bee/g')
TMP=$(mktemp -t ayb).wav
print -r -- "$TXT" | "$PIPER" -m "$MODEL" -s 805 --length-scale 1.1 -f "$TMP" 2>/dev/null
afconvert -f m4af -d aac "$TMP" "$2" && rm -f "$TMP"
