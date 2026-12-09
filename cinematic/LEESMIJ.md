# Kling-video afwerken (AYB Golden Hour)
1. Download de Kling-video (zonder watermerk) als `kling-dakdekker.mp4` in deze map.
2. `python3 maak_kling_video.py kling-dakdekker.mp4 stem-805-dakdekker.wav eindframe.mp4 ayb-dakdekker-golden-hour.mp4`
Resultaat: stem 805 (AY-WHY-BEE), dunne gouden golflijn, wind + trillende gsm + zachte muziek, fade naar zwart, eindframe. Voldoet aan Instagram Reel-eisen.

## Versie 2 (9 dec, Boss' feedback): dakdekker aan het werk + vallende meldingen
1. Download de nieuwe Kling-video (10 s) als `kling-dakdekker-v2.mp4`.
2. `python3 maak_kling_meldingen.py kling-dakdekker-v2.mp4 stem-805-meldingen.wav eindframe.mp4 ayb-dakdekker-v2.mp4`

## Versie 3 (9 dec avond): gsm in werkbroek, 12 s Kling-clip
1. Download de Kling-video (12 s) als `kling-dakdekker-v3.mp4`.
2. `T_VAL=8.0 T_WEG=10.6 T_KLING=12 python3 maak_kling_meldingen.py kling-dakdekker-v3.mp4 stem-805-meldingen-12s.wav eindframe.mp4 ayb-dakdekker-v3.mp4`
