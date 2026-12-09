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

## Versie 4 (9 dec 21u, Boss: "verder werken mag langer duren") — gebruikt de 12 s-clip van versie 3, gratis (geen nieuwe Kling)
`T_VAL=11.0 T_WEG=13.6 T_KLING=12 TRAAG=4 python3 maak_kling_meldingen.py kling-dakdekker-v3.mp4 stem-805-meldingen-lang.wav eindframe.mp4 ayb-dakdekker-v4.mp4`
(Na 12 s lopen de laatste 4 s van het werk in slow motion door; meldingen vallen op 11 s, AYB op 13,6 s; totaal ~24 s met eindframe.)

## EINDVERSIE (9 dec 21u55, Boss: "heel veel notificaties") — 12 s-clip van versie 3, gratis
`T_VAL=10.4 T_WEG=13.6 T_KLING=12 TRAAG=4 MELDINGEN=32 python3 maak_kling_meldingen.py kling-dakdekker-v3.mp4 stem-805-meldingen-lang.wav eindframe.mp4 ayb-dakdekker-promo.mp4`

## EINDVERSIE 2 (9 dec 22u29, Boss: "This is AYB mag weg")
Zelfde commando als de eindversie, maar met `stem-805-promo.wav` (laatste zin "This is AYB." weggehaald, duur gelijk).

## ANDERE VAKMANNEN (10 dec, Boss: zelfde idee, andere meldingen per vakman)
Per vakman staan Kling-prompt + meldingen in `vakmannen/<vakman>.json`. Stem blijft gelijk: `stem-805-promo.wav`.
`MELDINGEN_JSON=vakmannen/elektricien.json T_VAL=10.4 T_WEG=13.6 T_KLING=12 TRAAG=4 MELDINGEN=32 python3 maak_kling_meldingen.py kling-elektricien.mp4 stem-805-promo.wav eindframe.mp4 ayb-elektricien-promo.mp4`
TRAAG per clip kiezen: enkel het stuk waarin hij al terug aan het werk is, anders zie je de gsm twee keer.
