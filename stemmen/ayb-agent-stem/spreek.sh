#!/bin/zsh
# Gebruik: ./spreek.sh "Tekst met AYB erin" uitvoer.m4a [pauze_tussen_zinnen_in_sec, standaard 0.5]
# Vaste AYB-agentstem: libritts_r speaker 805, AYB = versie 3 "AY - WHY - BEE" (rustig, elke letter apart).
PY="${PIPER_PY:-$HOME/.ayb-stem/bin/python}"
TMP=$(mktemp -t ayb).wav
"$PY" -I "$(dirname $0)/spreek.py" "$1" "$TMP" "${3:-0.5}" && afconvert -f m4af -d aac "$TMP" "$2"; rm -f "$TMP"
