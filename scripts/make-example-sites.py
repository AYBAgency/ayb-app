# Maakt verzonnen voorbeeldwijken voor de demo: geen echte woning van iemand.
# Per voorbeeldklant: een woonstraat met huizen, tuinen, opritten, hagen en bomen, met
#  - hoogtekaart (DSM/DTM, 0,5 m) en grondplannen zoals de echte kaartdiensten ze geven,
#  - een luchtfoto die uit diezelfde wijk berekend is (dakpannen, gras, schaduwen van dezelfde zon als in 3D),
#  - een ruimere luchtfoto (600 m en 80 m) voor het Werf-scherm.
# De app bouwt er het 3D-huis uit op precies dezelfde manier als bij een echt adres.
# Gebruik: python3 scripts/make-example-sites.py   (schrijft src/data/demo-sites/voorbeeld-*.json)
import json, math, base64, io, random
import numpy as np
from PIL import Image, ImageFilter

R, STEP = 60, 0.5
N = int(2 * R / STEP)
SUN = np.array([-28.0, -34.0, 46.0])  # zelfde zon als in de 3D (x oost, y noord, z omhoog)

# naam: lat, lon (zoals in src/lib/demo.ts), zaadje, dak van het huis van de klant, draaiing van de wijk
SITES = {
    'voorbeeld-kastanjelaan': dict(lat=50.781200, lon=5.452400, seed=7, roof='gable', color='rood', storeys=2, rot=14),
    'voorbeeld-beukenhof': dict(lat=50.784600, lon=5.471800, seed=21, roof='hip', color='lei', storeys=2, rot=-9),
    'voorbeeld-eikenlaan': dict(lat=50.775300, lon=5.446900, seed=33, roof='gable', color='rood', storeys=1, rot=23),
    'voorbeeld-lindedreef': dict(lat=50.962400, lon=3.744100, seed=45, roof='hip', color='lei', storeys=2, rot=4),
    'voorbeeld-populierstraat': dict(lat=51.031900, lon=3.732600, seed=57, roof='gable', color='bruin', storeys=2, rot=-17),
}
ROOF_COLORS = {  # sRGB van de pannen/leien op een luchtfoto
    'rood': (148, 66, 46), 'oranje': (166, 92, 58), 'bruin': (104, 66, 50), 'antraciet': (62, 64, 68), 'lei': (78, 84, 94), 'grijs': (110, 108, 104),
}

# ---------------------------------------------------------------- wijk (in plan-coördinaten, rechthoeken)
STREET_W, WALK = 7.0, 1.8
BLOCK = 64.0  # afstand tussen twee straten (oost-west)

def make_plan(cfg):
    rnd = random.Random(cfg['seed'])
    houses, garages, plots, trees, hedges, drives, terraces, paths = [], [], [], [], [], [], [], []
    streets_y = [-16.0 + BLOCK * k for k in range(-2, 3)]  # woonstraten (oost-west)
    cross_x = [80.0 + 160 * k for k in range(-2, 2)]  # zijstraten (noord-zuid), buiten het midden
    half_s = STREET_W / 2 + WALK
    for sy in streets_y:
        for side in (1, -1):  # 1 = huizen ten noorden van de straat (voorgevel naar het zuiden)
            front = sy + side * half_s
            depth = (BLOCK - 2 * half_s) / 2
            for xi in range(len(cross_x) - 1):
                x0, x1 = cross_x[xi] + half_s, cross_x[xi + 1] - half_s
                def split(a, b):
                    out, x = [], a
                    while b - x >= 12:
                        w = rnd.uniform(16, 23)
                        if b - (x + w) < 12: w = b - x
                        out.append((x, w, False)); x += w
                    return out
                is_t = sy == -16.0 and side == 1 and x0 < -11 and x1 > 11
                spans = split(x0, -11) + [(-11.0, 22.0, True)] + split(11, x1) if is_t else split(x0, x1)
                for x, w, target in spans:
                    plot = dict(x0=x, x1=x + w, f=front, b=front + side * depth, side=side, target=target)
                    plots.append(plot)
                    # huis
                    setback = 6.0 if target else rnd.uniform(4.5, 8.5)
                    if target:
                        hw, hd, hx = 11.0, 9.0, -7.0
                        storeys, roof, color = cfg['storeys'], cfg['roof'], cfg['color']
                        slope = 40 if roof == 'gable' else 35
                    else:
                        hw = min(w - rnd.uniform(5.5, 8), rnd.uniform(8.5, 12.5)); hd = rnd.uniform(8, 10.5)
                        hx = x + rnd.uniform(1.8, max(2.0, w - hw - 4.5))
                        storeys = 1 if rnd.random() < 0.22 else 2
                        roof = 'hip' if rnd.random() < 0.35 else 'gable'
                        color = rnd.choice(['rood', 'rood', 'oranje', 'bruin', 'antraciet', 'antraciet', 'lei', 'grijs'])
                        slope = rnd.uniform(33, 45)
                    hf = front + side * setback
                    eave = 5.9 if storeys == 2 else 3.1
                    if not target: eave += rnd.uniform(-0.3, 0.4)
                    h = dict(x0=hx, x1=hx + hw, y0=min(hf, hf + side * hd), y1=max(hf, hf + side * hd), eave=eave, roof=roof,
                             slope=math.radians(slope), color=color, target=target, side=side, tone=rnd.uniform(-10, 10))
                    houses.append(h)
                    # garage met plat dak naast het huis, oprit ervoor
                    gx = h['x1'] + 0.6
                    if (target or rnd.random() < 0.6) and gx + 3.4 < x + w - 0.6:
                        gd = 6.5
                        g = dict(x0=gx, x1=gx + 3.4, y0=min(hf, hf + side * gd), y1=max(hf, hf + side * gd), eave=3.0, roof='flat', color='plat', target=False, side=side, tone=0)
                        garages.append(g)
                        drives.append(dict(x0=gx - 0.2, x1=gx + 3.6, y0=min(front, hf), y1=max(front, hf)))
                    else:
                        drives.append(dict(x0=hx + 0.5, x1=hx + 3.5, y0=min(front, hf), y1=max(front, hf)))
                    # pad naar de voordeur
                    dx = (h['x0'] + h['x1']) / 2
                    paths.append(dict(x0=dx - 0.6, x1=dx + 0.6, y0=min(front, hf), y1=max(front, hf)))
                    # terras achteraan
                    hb = hf + side * hd
                    terraces.append(dict(x0=h['x0'] + 0.5, x1=min(h['x1'], h['x0'] + 7), y0=min(hb, hb + side * 3.5), y1=max(hb, hb + side * 3.5)))
                    # haag rond de tuin
                    pb = plot['b']
                    hedges.append(dict(x0=x, x1=x + 0.8, y0=min(hb, pb), y1=max(hb, pb), h=rnd.uniform(1.4, 1.9)))
                    hedges.append(dict(x0=x, x1=x + w, y0=min(pb, pb - side * 0.8), y1=max(pb, pb - side * 0.8), h=rnd.uniform(1.4, 1.9)))
                    if rnd.random() < 0.6:
                        hedges.append(dict(x0=x + 0.8, x1=min(drives[-1]['x0'], h['x0']) - 0.3, y0=min(front + side * 0.3, front + side * 1.0), y1=max(front + side * 0.3, front + side * 1.0), h=0.9))
                    # bomen in de achtertuin (niet bij het huis van de klant vooraan)
                    for _ in range(rnd.choice([0, 1, 1, 2, 2, 3])):
                        tx = rnd.uniform(x + 3, x + w - 3); ty = hb + side * rnd.uniform(7, max(7.5, depth - setback - hd - 3))
                        trees.append((tx, ty, rnd.uniform(7, 13), rnd.uniform(2.4, 4.2)))
                    if not target and rnd.random() < 0.3:
                        tx = rnd.uniform(x + 2, hx - 1) if hx - x > 4 else x + w - 2.5
                        trees.append((tx, front + side * rnd.uniform(1.8, 3.2), rnd.uniform(4.5, 7), rnd.uniform(1.6, 2.4)))
        # straatbomen langs het voetpad
        for tx in np.arange(cross_x[0] + 6, cross_x[-1] - 6, 13.0):
            if all(abs(tx - cx) > 9 for cx in cross_x) and abs(tx + 4.5) > 6:
                for side in (1, -1):
                    trees.append((tx + rnd.uniform(-1, 1), sy + side * (STREET_W / 2 + 0.9), rnd.uniform(7.5, 10.5), rnd.uniform(2.0, 2.8)))
    half = STREET_W / 2 + WALK
    res = (cross_x[0] - half, cross_x[-1] + half, streets_y[0] - BLOCK / 2, streets_y[-1] + BLOCK / 2)
    # wegen: woonstraten binnen de wijk, de hoofdstraat en één zijstraat lopen door tussen de velden
    roads = [('y', sy, res[0], res[1]) for sy in streets_y] + [('x', sx, res[2], res[3]) for sx in cross_x]
    roads += [('y', -16.0, -2000, 2000), ('x', 80.0, -2000, 2000)]
    # velden rond de wijk, met bomenrijen langs sommige perceelranden
    fields = []
    for fx in range(-8, 8):
        for fy in range(-8, 8):
            fields.append(dict(i=fx, j=fy, col=rnd.choice([(118, 98, 74), (104, 124, 70), (150, 140, 96), (86, 108, 62), (128, 112, 84), (96, 118, 66)]), dir=rnd.random() < 0.5))
            if rnd.random() < 0.25:
                ex = fx * 110 + 40.0
                for ty in np.arange(fy * 150, fy * 150 + 150, 9.0):
                    if not (res[0] - 10 < ex < res[1] + 10 and res[2] - 10 < ty < res[3] + 10):
                        trees.append((ex + rnd.uniform(-0.8, 0.8), ty, rnd.uniform(8, 13), rnd.uniform(2.6, 3.8)))
    return dict(houses=houses + garages, roads=roads, res=res, fields=fields, trees=trees, hedges=hedges, drives=drives, terraces=terraces, paths=paths, plots=plots,
                streets_y=streets_y, cross_x=cross_x, rot=math.radians(cfg['rot']), seed=cfg['seed'])

# ---------------------------------------------------------------- rasters
def noise(shape, scale, seed):
    rs = np.random.RandomState(seed)
    small = (max(2, int(shape[0] / scale)), max(2, int(shape[1] / scale)))
    a = rs.rand(*small).astype(np.float32)
    im = Image.fromarray((a * 255).astype(np.uint8)).resize((shape[1], shape[0]), Image.BICUBIC)
    return np.asarray(im, dtype=np.float32) / 255 - 0.5

def roof_height(h, px, py):
    """Dakhoogte boven het maaiveld (of -1 buiten het dak), met 0,35 m overstek."""
    ov = 0.0 if h['roof'] == 'flat' else 0.35
    inside = (px >= h['x0'] - ov) & (px <= h['x1'] + ov) & (py >= h['y0'] - ov) & (py <= h['y1'] + ov)
    t = math.tan(h['slope']) if h['roof'] != 'flat' else 0
    cx, cy = (h['x0'] + h['x1']) / 2, (h['y0'] + h['y1']) / 2
    hd, hw = (h['y1'] - h['y0']) / 2, (h['x1'] - h['x0']) / 2
    if h['roof'] == 'flat':
        z = np.full(px.shape, h['eave'] + 0.2, np.float32)
    elif h['roof'] == 'gable':  # nok evenwijdig aan de straat
        z = h['eave'] + t * (hd - np.abs(py - cy))
    else:  # schilddak
        z = h['eave'] + t * np.minimum(hd - np.abs(py - cy), hw - np.abs(px - cx))
    return np.where(inside, z, -1.0)

def rasterize(plan, cx, cy, size, res, seed):
    """Alles op een raster: hoogtes, soort ondergrond en dakgegevens. (cx,cy) = midden, size = meter, res = pixels."""
    s = size / res
    xs = cx - size / 2 + (np.arange(res) + 0.5) * s
    ys = cy + size / 2 - (np.arange(res) + 0.5) * s
    X, Y = np.meshgrid(xs, ys)
    c, sn = math.cos(-plan['rot']), math.sin(-plan['rot'])
    PX, PY = X * c - Y * sn, X * sn + Y * c  # plan-coördinaten
    kind = np.zeros(X.shape, np.uint8)  # 0 gras, 1 asfalt, 2 voetpad, 3 oprit, 4 terras, 5 haag, 6 boord, 7 pad
    rx0, rx1, ry0, ry1 = plan.get('res', (-1e9, 1e9, -1e9, 1e9))
    inres = (PX > rx0) & (PX < rx1) & (PY > ry0) & (PY < ry1)
    fid = np.zeros(X.shape, np.int32) - 1
    if 'fields' in plan:
        kind[~inres] = 8
        fi = np.clip(np.floor((PX - 40) / 110).astype(np.int32) + 8, 0, 15); fj = np.clip(np.floor(PY / 150).astype(np.int32) + 8, 0, 15)
        fid = np.where(~inres, fi * 16 + fj, -1)
    for ax, pos, a, b in plan.get('roads', []):
        u, v = (PY, PX) if ax == 'y' else (PX, PY)
        span = (v >= a) & (v <= b)
        walk = inres if a > -1000 else (inres & span)
        kind[span & walk & (np.abs(u - pos) < STREET_W / 2 + WALK) & (kind != 1)] = 2
        kind[span & walk & (np.abs(u - pos) < STREET_W / 2 + 0.15) & (kind != 1)] = 6
        kind[span & (np.abs(u - pos) < (STREET_W / 2 if a > -1000 else 3.0))] = 1
    box = lambda b: (PX >= b['x0']) & (PX <= b['x1']) & (PY >= b['y0']) & (PY <= b['y1'])
    for d in plan['drives']: kind[box(d) & (kind == 0)] = 3
    for d in plan['paths']: kind[box(d) & (kind == 0)] = 7
    for d in plan['terraces']: kind[box(d) & (kind == 0)] = 4
    obj = np.zeros(X.shape, np.float32)  # hoogte boven het maaiveld
    for hg in plan['hedges']:
        m = box(hg) & (kind == 0); kind[m] = 5; obj[m] = hg['h']
    roof_id = np.full(X.shape, -1, np.int32)
    for i, h in enumerate(plan['houses']):
        if h['x1'] < PX.min() - 2 or h['x0'] > PX.max() + 2 or h['y1'] < PY.min() - 2 or h['y0'] > PY.max() + 2: continue
        z = roof_height(h, PX, PY)
        m = z > obj; obj[m] = z[m]; roof_id[m] = i
    tree = np.zeros(X.shape, np.float32)
    for (tx, ty, th, tr) in plan['trees']:
        if tx < PX.min() - 6 or tx > PX.max() + 6 or ty < PY.min() - 6 or ty > PY.max() + 6: continue
        d2 = (PX - tx) ** 2 + (PY - ty) ** 2
        m = d2 < (tr * 1.15) ** 2
        if not m.any(): continue
        ang = np.arctan2(PY[m] - ty, PX[m] - tx)
        rr = tr * (1 + 0.07 * np.sin(ang * 3 + tx) + 0.06 * np.sin(ang * 7 + ty) + 0.04 * np.sin(ang * 13 + tx * ty))
        dd = np.sqrt(d2[m]) / rr
        z = np.where(dd < 1, th - tr * 0.9 + tr * 0.9 * np.sqrt(np.clip(1 - dd ** 2, 0, 1)), -1)
        cur = obj[m]; upd = z > cur
        cur[upd] = z[upd]; obj[m] = cur
        t2 = tree[m]; t2[upd] = 1; tree[m] = t2
        r2 = roof_id[m]; r2[upd] = -1; roof_id[m] = r2
    ground = 0.4 * np.sin(PX / 90.0) + 0.3 * np.cos(PY / 70.0) + 0.002 * PX  # zacht glooiend
    ground = ground - np.where(kind == 1, 0.12, 0) - np.where(kind == 6, 0.06, 0)
    return dict(X=X, Y=Y, PX=PX, PY=PY, kind=kind, fid=fid, obj=obj, roof=roof_id, tree=tree, ground=ground.astype(np.float32), s=s)

def render(plan, cx, cy, size, res, seed):
    g = rasterize(plan, cx, cy, size, res, seed)
    shp, s = g['kind'].shape, g['s']
    H = g['ground'] + g['obj']
    n1, n2, n3 = noise(shp, max(2, 3 / s), seed), noise(shp, max(2, 0.6 / s), seed + 1), noise(shp, max(2, 12 / s), seed + 2)
    fine = (np.random.RandomState(seed + 3).rand(*shp).astype(np.float32) - 0.5)
    col = np.zeros(shp + (3,), np.float32)
    def put(m, rgb, var=0.0, fvar=0.0):
        base = np.array(rgb, np.float32)
        v = 1 + var * (n1 * 0.7 + n3 * 0.6) + fvar * fine
        col[m] = base * v[m][:, None]
    k = g['kind']
    # gras met maaistroken
    stripes = 0.05 * np.sign(np.sin(g['PX'] / 1.4)) * (np.abs(n3) < 0.35)
    lawn = np.array([98, 122, 68], np.float32)
    col[k == 0] = (lawn * (1 + 0.16 * n1 + 0.08 * n3 + 0.1 * fine + stripes * 0.6)[..., None])[k == 0]
    # velden: elk perceel zijn eigen gewas, met rijen
    if (k == 8).any():
        for f in plan['fields']:
            m = g['fid'] == (f['i'] + 8) * 16 + (f['j'] + 8)
            if not m.any(): continue
            rows = np.sin((g['PX'] if f['dir'] else g['PY']) / 0.45 * math.pi)
            col[m] = (np.array(f['col'], np.float32) * (1 + 0.1 * n1 + 0.08 * n3 + 0.06 * rows + 0.08 * fine)[..., None])[m]
    put(k == 1, (76, 78, 80), 0.12, 0.18)
    tile = lambda a, p: (np.abs(((a / p) % 1) - 0.5) > 0.47)
    walk = (tile(g['PX'], 0.3) | tile(g['PY'], 0.3)).astype(np.float32)
    put(k == 2, (172, 168, 158), 0.08, 0.1); col[(k == 2) & (walk > 0)] *= 0.86
    put(k == 6, (196, 194, 188), 0.04, 0.05)
    put(k == 3, (150, 118, 98), 0.1, 0.16)
    pav = (tile(g['PX'] + 0.1 * (np.floor(g['PY'] / 0.1) % 2), 0.2) | tile(g['PY'], 0.1))
    col[(k == 3) & pav] *= 0.85
    put(k == 7, (186, 180, 170), 0.06, 0.08)
    put(k == 4, (168, 160, 150), 0.06, 0.08); col[(k == 4) & (tile(g['PX'], 0.6) | tile(g['PY'], 0.6))] *= 0.85
    put(k == 5, (52, 82, 40), 0.3, 0.35)
    # daken: kleur, pannenrijen haaks op de helling, nok en hoekkepers
    rid = g['roof']
    for i in np.unique(rid[rid >= 0]):
        h = plan['houses'][i]; m = rid == i
        if h['roof'] == 'flat':
            put(m, (88, 88, 86), 0.1, 0.12); continue
        base = np.array(ROOF_COLORS[h['color']], np.float32) * (1 + h['tone'] / 100)
        cxh, cyh = (h['x0'] + h['x1']) / 2, (h['y0'] + h['y1']) / 2
        dy_, dx_ = np.abs(g['PY'] - cyh), np.abs(g['PX'] - cxh)
        hd, hw = (h['y1'] - h['y0']) / 2, (h['x1'] - h['x0']) / 2
        along_y = (h['roof'] == 'gable') | ((hd - dy_) <= (hw - dx_))
        course = np.where(along_y, g['PY'], g['PX'])
        pitch = 0.34 if h['color'] not in ('lei',) else 0.22
        rows = (((course / pitch) % 1) < 0.18).astype(np.float32)
        shade = 1 - 0.22 * rows + 0.12 * n2 + 0.06 * fine + 0.08 * n1
        col[m] = base * shade[m][:, None]
    tm = g['tree'] > 0
    tcol = np.array([58, 92, 46], np.float32)
    col[tm] = (tcol * (1 + 0.45 * n2 + 0.3 * n1 + 0.2 * fine)[..., None])[tm]
    # licht: helling ten opzichte van de zon
    gy, gx = np.gradient(H, s)  # gy naar het zuiden (rijen), gx naar het oosten
    nx, ny, nz = -gx, gy, np.ones_like(H)
    ln = np.sqrt(nx ** 2 + ny ** 2 + nz ** 2)
    sun = SUN / np.linalg.norm(SUN)
    lam = np.clip((nx * sun[0] + ny * sun[1] + nz * sun[2]) / ln, 0, 1)
    flat = sun[2]
    light = 0.55 + 0.45 * lam / flat
    # slagschaduwen: van elk punt naar de zon toe kijken of er iets hoger staat
    hdir = SUN[:2] / np.linalg.norm(SUN[:2]); rise = SUN[2] / np.linalg.norm(SUN[:2])
    shadow = np.zeros(shp, np.float32)
    maxd = 18.0
    for dist in np.arange(s, maxd, max(s, 0.25)):
        di = int(round(-hdir[1] * dist / s)); dj = int(round(hdir[0] * dist / s))  # rij omlaag = zuid
        if di == 0 and dj == 0: continue
        sh = np.full(shp, -1e9, np.float32)
        r0, r1 = max(0, -di), min(shp[0], shp[0] - di); c0, c1 = max(0, -dj), min(shp[1], shp[1] - dj)
        sh[r0:r1, c0:c1] = H[r0 + di:r1 + di, c0 + dj:c1 + dj]
        shadow = np.maximum(shadow, (sh > H + dist * rise + 0.05).astype(np.float32))
    shadow = np.asarray(Image.fromarray((shadow * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(max(0.6, 0.25 / s))), np.float32) / 255
    # donkerder onder bomen en tegen muren (omgevingslicht)
    out = col * light[..., None] * (1 - 0.48 * shadow)[..., None]
    out = out * np.array([1.0, 1.0, 1.04]) + np.array([4, 6, 10])  # beetje lucht in de schaduwen
    img = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))
    return img, g

def jpeg(img, q=82):
    b = io.BytesIO(); img.save(b, 'JPEG', quality=q, optimize=True); return base64.b64encode(b.getvalue()).decode()

def build(key, cfg):
    plan = make_plan(cfg)
    # hoogtekaart op het raster van de app (rij 0 = noord, celmiddens)
    _, g = render(plan, 0, 0, 2 * R, N, cfg['seed'])
    dtm = g['ground'] + 30.0
    dsm = dtm + g['obj']
    lo = float(min(dtm.min(), dsm.min())) - 1
    enc = lambda a: base64.b64encode(np.round((a - lo) * 100).clip(0, 65534).astype('<u2').tobytes()).decode()
    # grondplannen (zoals het kadaster): huizen en garages binnen het gebied, in wereldcoördinaten
    c, sn = math.cos(plan['rot']), math.sin(plan['rot'])
    fps, target = [], -1
    for h in plan['houses']:
        pts = [(h['x0'], h['y0']), (h['x1'], h['y0']), (h['x1'], h['y1']), (h['x0'], h['y1']), (h['x0'], h['y0'])]
        w = [[round(x * c - y * sn, 3), round(x * sn + y * c, 3)] for x, y in pts]
        if all(abs(px) > R + 5 or abs(py) > R + 5 for px, py in w): continue
        if h['target']: target = len(fps)
        fps.append({'rings': [w]})
    ortho, _ = render(plan, 0, 0, 2 * R, 1280, cfg['seed'])
    wide, _ = render(plan, 0, 0, 600, 1280, cfg['seed'])
    close, _ = render(plan, 0, 0, 80, 1024, cfg['seed'])
    out = {'key': f"BE:{cfg['lat']:.6f},{cfg['lon']:.6f}", 'n': N, 'lo': lo, 'dsm': enc(dsm), 'dtm': enc(dtm), 'footprints': fps, 'target': target,
           'ortho': jpeg(ortho), 'aerial': {'600': jpeg(wide, 78), '80': jpeg(close, 82)}, 'example': True}
    json.dump(out, open(f"src/data/demo-sites/{key}.json", 'w'), separators=(',', ':'))
    ortho.save(f"/tmp/{key}.jpg"); wide.save(f"/tmp/{key}-wide.jpg")
    print(key, len(fps), 'gebouwen, doel', target, round(len(json.dumps(out)) / 1e6, 2), 'MB')

if __name__ == '__main__':
    import sys
    for key, cfg in SITES.items():
        if len(sys.argv) > 1 and key not in sys.argv[1:]: continue
        build(key, cfg)
