"""Leesbare AYB-tekst op video: groot, veilig geplaatst, zachte donkere gloed (geen blok). Controleert zelf het contrast.
In een montagescript: im = tekst(im, "Every invoice.\\nFollowed up.", alpha=0..1)"""
import sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter
W, H = 1080, 1920
# veilige zone TikTok/Reels: niets in bovenste 270, onderste 480, rechtse 140 px
LINKS, RECHTS, ONDER = 140, W - 140, H - 480
WIT, GOUD, NACHT = (255, 255, 255), (245, 205, 120), (5, 9, 18)
def font(sz):
    for p, i in (("/System/Library/Fonts/Avenir Next.ttc", 2), ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 0)):
        try: return ImageFont.truetype(p, sz, index=i)
        except OSError: pass
    raise SystemExit("geen lettertype gevonden")
def lum(c): return sum(k * ((v/255/12.92) if v/255 <= .03928 else ((v/255+.055)/1.055)**2.4) for k, v in zip((.2126, .7152, .0722), c[:3]))
def tekst(im, txt, alpha=1.0, kleur=WIT, maat=92, onder=ONDER, controle=False):
    regels = txt.split("\n"); meet = ImageDraw.Draw(im)
    while maat > 64 and max(meet.textlength(r, font=font(maat)) for r in regels) > RECHTS - LINKS: maat -= 2
    f = font(maat); assert max(meet.textlength(r, font=f) for r in regels) <= RECHTS - LINKS, "tekst te lang: splits in meer regels"
    stap = int(maat * 1.22); y0 = onder - stap * len(regels); br = max(meet.textlength(r, font=f) for r in regels)
    g = Image.new("L", (W, H), 0); ImageDraw.Draw(g).rounded_rectangle([W/2-br/2-70, y0-50, W/2+br/2+70, onder+50], 120, fill=205)
    g = g.filter(ImageFilter.GaussianBlur(60)).point(lambda v: int(v * alpha))
    uit = im.convert("RGB"); uit.paste(Image.new("RGB", (W, H), NACHT), (0, 0), g)
    if controle:   # slechtste 2% van de achtergrond achter de letters
        px = sorted(lum(p) for p in uit.crop((int(W/2-br/2), y0, int(W/2+br/2), onder)).resize((120, 40)).get_flattened_data())
        c = (lum(kleur) + .05) / (px[int(len(px) * .98)] + .05); print(f"{txt!r}: letter {maat}px, contrast {c:.1f}:1", "OK" if c >= 4.5 else "TE LAAG")
    m = Image.new("L", (W, H), 0); d = ImageDraw.Draw(m)
    for i, r in enumerate(regels): d.text((W/2, y0 + i*stap), r, font=f, fill=int(255*alpha), anchor="ma")
    uit.paste(Image.new("RGB", (W, H), kleur), (0, 0), m); return uit
