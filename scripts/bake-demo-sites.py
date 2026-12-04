# Bakt de omgeving (luchtfoto, hoogtes, gebouwen) van een ECHT adres in, om de 3D met echte gegevens te testen
# zonder kaartdiensten (Vlaanderen: Digitaal Vlaanderen, Nederland: PDOK). De demo zelf gebruikt verzonnen wijken
# (scripts/make-example-sites.py); zet een echt adres dus niet in de demo die naar buiten gaat.
import json, math, base64, io, subprocess, urllib.request
from PIL import Image
import numpy as np

R, STEP = 60, 0.5
N = int(2 * R / STEP)
SITES = {  # lat, lon zoals in src/lib/demo.ts
    'tongeren-bilzersteenweg': (50.796870, 5.465027, 'BE'),
    'tongeren-hasseltsesteenweg': (50.790320, 5.450383, 'BE'),
    'tongeren-sint-truiderstraat': (50.780142, 5.461126, 'BE'),
    'merelbeke-molenstraat': (50.967203, 3.731916, 'BE'),
    'gent-kortrijksesteenweg': (51.041036, 3.717649, 'BE'),
    'amsterdam-nieuwendammerdijk': (52.391559, 4.935147, 'NL'),
}
DEFS = {  # zelfde omrekening als de app (proj4 in src/lib/site.ts)
    'BE': ('EPSG:31370', '+proj=lcc +lat_1=51.16666723333333 +lat_2=49.8333339 +lat_0=90 +lon_0=4.367486666666666 +x_0=150000.013 +y_0=5400088.438 +ellps=intl +towgs84=-106.8686,52.2978,-103.7239,0.3366,-0.457,1.8422,-1.2747 +units=m +no_defs'),
    'NL': ('EPSG:28992', '+proj=sterea +lat_0=52.15616055555555 +lon_0=5.38763888888889 +k=0.9999079 +x_0=155000 +y_0=463000 +ellps=bessel +towgs84=565.417,50.3319,465.552,-0.398957,0.343988,-1.8774,4.0725 +units=m +no_defs'),
}
SRC = {
    'BE': {'wcs': lambda c: f"https://geo.api.vlaanderen.be/DHMV/wcs?service=WCS&version=1.0.0&request=GetCoverage&coverage={'DHMVII_DSM_1m' if c == 'dsm' else 'DHMVII_DTM_1m'}&FORMAT=GeoTIFF",
           'wfs': 'https://geo.api.vlaanderen.be/GRB/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=GRB:GBG&outputFormat=application/json',
           'ortho': 'https://geo.api.vlaanderen.be/OMWRGBMRVL/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Ortho&STYLES='},
    'NL': {'wcs': lambda c: f"https://service.pdok.nl/rws/ahn/wcs/v1_0?service=WCS&version=1.0.0&request=GetCoverage&coverage={c}_05m&FORMAT=GEOTIFF",
           'wfs': 'https://service.pdok.nl/lv/bag/wfs/v2_0?service=WFS&version=2.0.0&request=GetFeature&typeNames=bag:pand&outputFormat=application/json&count=1000',
           'ortho': 'https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Actueel_orthoHR&STYLES='},
}

def proj(lat, lon, country):
    crs, d = DEFS[country]
    js = (f"import proj4 from 'proj4';proj4.defs('{crs}','{d}');"
          f"console.log(JSON.stringify(proj4('EPSG:4326','{crs}',[{lon},{lat}])))")
    return json.loads(subprocess.check_output(['node', '--input-type=module', '-e', js]))

def get(url):
    for i in range(3):
        try:
            with urllib.request.urlopen(url, timeout=60) as r: return r.read()
        except Exception as e:
            if i == 2: raise
def inside(r, x, y):
    c = False; j = len(r) - 1
    for i in range(len(r)):
        xi, yi = r[i]; xj, yj = r[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi: c = not c
        j = i
    return c
def dist(r, x, y):
    d = 1e9
    for i in range(len(r)):
        ax, ay = r[i - 1]; bx, by = r[i]; dx, dy = bx - ax, by - ay
        t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy or 1)))
        d = min(d, math.hypot(ax + t * dx - x, ay + t * dy - y))
    return d

def bake(key, lat, lon, country, cx, cy):
    crs, src = DEFS[country][0], SRC[country]
    bb = f"{cx-R:.2f},{cy-R:.2f},{cx+R:.2f},{cy+R:.2f}"
    def grid(cov):
        raw = get(f"{src['wcs'](cov)}&CRS={crs}&BBOX={bb}&WIDTH={N}&HEIGHT={N}")
        a = np.array(Image.open(io.BytesIO(raw)), dtype=np.float32)
        a[(a < -1000) | (a > 10000) | ~np.isfinite(a)] = np.nan
        return a
    dsm, dtm = grid('dsm'), grid('dtm')
    lo = float(min(np.nanmin(dsm), np.nanmin(dtm))) - 1
    # 65535 = geen meting (wordt in de app opgevuld, net als bij live gegevens)
    enc = lambda a: base64.b64encode(np.where(np.isnan(a), 65535, np.round((a - lo) * 100).clip(0, 65534)).astype('<u2').tobytes()).decode()
    gj = json.loads(get(f"{src['wfs']}&srsName={crs}&bbox={bb},{crs}"))
    fps = []
    for f in gj['features']:
        g = f['geometry']; polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates'] if g['type'] == 'MultiPolygon' else []
        for p in polys: fps.append({'rings': [[[round(x - cx, 3), round(y - cy, 3)] for x, y in ring] for ring in p]})
    fps = [f for f in fps if len(f['rings'][0]) >= 4]
    target, bd = -1, 20
    for i, f in enumerate(fps):
        d = 0 if inside(f['rings'][0], 0, 0) else dist(f['rings'][0], 0, 0)
        if d < bd: bd, target = d, i
    jpg = get(f"{src['ortho']}&CRS={crs}&BBOX={bb}&WIDTH=1280&HEIGHT=1280&FORMAT=image/jpeg")
    im = Image.open(io.BytesIO(jpg)); buf = io.BytesIO(); im.save(buf, 'JPEG', quality=80)
    out = {'key': f"{country}:{lat:.6f},{lon:.6f}", 'n': N, 'lo': lo, 'dsm': enc(dsm), 'dtm': enc(dtm), 'footprints': fps, 'target': target,
           'ortho': base64.b64encode(buf.getvalue()).decode()}
    json.dump(out, open(f"src/data/demo-sites/{key}.json", 'w'), separators=(',', ':'))
    print(key, len(fps), 'gebouwen, doel', target, round(len(json.dumps(out)) / 1e6, 2), 'MB')

import sys
for key, (lat, lon, country) in SITES.items():
    if len(sys.argv) > 1 and key not in sys.argv[1:]: continue
    bake(key, lat, lon, country, *proj(lat, lon, country))
