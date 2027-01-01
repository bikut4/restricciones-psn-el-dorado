# -*- coding: utf-8 -*-
"""Piso de la zona de mantenimiento G, que la foto aérea de 2025 (IDECA) no cubre, y relleno de lo que queda por fuera de ella.
No es una foto: es una recreación. Los contornos (calles, hangar, plataforma, recinto de pruebas) son los del mapa abierto que ya usa el
mapa grande (datos/zona_g.json) y las texturas de pasto, asfalto y concreto son pedazos de la misma foto de IDECA (CC BY 4.0).
Uso: python3 -I herramientas/zona_g.py <carpeta de mapa-psn-el-dorado-ocupacion>   (pide numpy, opencv y pillow)"""
import hashlib, io, json, math, os, sys
import cv2, numpy as np
from PIL import Image

M = sys.argv[1].rstrip('/') + '/'
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'
P, OUT = M + 'simulacion/piso/', R + 'datos/piso_g/'
os.makedirs(OUT, exist_ok=True)
G = json.load(io.open(R + 'datos/zona_g.json', encoding='utf-8'))
geo = json.load(io.open(R + 'datos/geo_mapa.json', encoding='utf-8'))
IND = {tuple(q) for q in json.load(io.open(R + 'datos/piso.json', encoding='utf-8'))['a']}
rnd = np.random.default_rng(7)


def cuadro(i, j):
    return np.array(Image.open(f'{P}a{i}_{j}.webp').convert('RGBA'))


# ---------- texturas: pedazos lisos de la foto ----------
def muestras(n=112):
    pas, asf, con = [], [], []
    for i, j in sorted(IND):
        if not (4 <= i <= 20 and 2 <= j <= 13):
            continue
        a = cuadro(i, j)
        for y in range(0, a.shape[0] - n, 56):
            for x in range(0, a.shape[1] - n, 56):
                q = a[y:y + n, x:x + n]
                if q[..., 3].min() < 255:
                    continue
                r, g, b = (q[..., k].astype(np.float32) for k in range(3))
                me = (r.mean(), g.mean(), b.mean())
                gris = (r + g + b) / 3
                s = gris.std()
                bajo = cv2.resize(gris, (4, 4), interpolation=cv2.INTER_AREA).std()
                if g.mean() - b.mean() > 26 and 62 < g.mean() < 96 and s < 11 and bajo < 4:
                    pas.append((s, q[..., :3]))
                elif max(me) - min(me) < 26 and s < 11 and bajo < 4 and (r - b).std() < 7:
                    if 84 < gris.mean() < 116 and max(me) - min(me) < 14:
                        asf.append((s, q[..., :3]))
                    elif 126 < gris.mean() < 186:
                        con.append((s, q[..., :3]))
    f = lambda L, k: [q for _, q in sorted(L, key=lambda t: t[0])[:k]]
    print('muestras', len(pas), len(asf), len(con))
    return f(pas, 60), f(asf, 16), f(con, 14)


def teje(L, w, h, n=112, s=48, une=.75):
    """cubre w×h con los pedazos, mezclados por los bordes; `une` acerca todos al mismo tono"""
    med = np.mean([q.reshape(-1, 3).mean(0) for q in L], 0)
    v = np.minimum(np.arange(n) + 1, n - np.arange(n)).astype(np.float32)
    v = np.clip(v / (n - s), 0, 1)
    v = (v[:, None] * v[None])[..., None]
    A, W = np.zeros((h + 2 * n, w + 2 * n, 3), np.float32), np.zeros((h + 2 * n, w + 2 * n, 1), np.float32)
    for y in range(0, h + n, s):
        for x in range(0, w + n, s):
            q = L[rnd.integers(len(L))].astype(np.float32)
            q = q - (q.reshape(-1, 3).mean(0) - med) * une
            k = rnd.integers(8)
            q = np.rot90(q, k & 3)
            q = q[::-1] if k & 4 else q
            A[y:y + n, x:x + n] += q * v ** 3
            W[y:y + n, x:x + n] += v ** 3
    o = (A / W)[n // 2:n // 2 + h, n // 2:n // 2 + w]
    # mezclar suaviza: se devuelve algo del grano
    fino = o - cv2.GaussianBlur(o, (0, 0), 2)
    return o + fino * .7


_N = {}


def nube(x0, y0, w, h, e, t, f):
    """manchas suaves de tamaño t (unidades del mapa), ancladas al mapa: caen igual a cualquier escala"""
    if t not in _N:
        _N[t] = np.random.default_rng(t).normal(0, 1, (int(9000 / t) + 6, int(13000 / t) + 6)).astype(np.float32)
    x, y = np.meshgrid((np.arange(w, dtype=np.float32) / e + x0 + t) / t, (np.arange(h, dtype=np.float32) / e + y0 + t) / t)
    return cv2.remap(_N[t], x, y, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)[..., None] * f


def pinta(x0, y0, x1, y1, e, T):
    """dibuja la caja (unidades del mapa) a e puntos por unidad"""
    w, h = int((x1 - x0) * e), int((y1 - y0) * e)
    k = 4  # medios puntos para que los bordes queden suaves
    pts = lambda L: (np.array(L, np.float64) - [x0, y0]) * e
    fx = lambda L: np.round(pts(L) * 16).astype(np.int32)

    def lin(L, a, m=None):
        m = np.zeros((h, w), np.uint8) if m is None else m
        cv2.polylines(m, [fx(L)], False, 255, max(1, int(round(a * e))), cv2.LINE_AA, 4)
        return m

    def pol(L, m=None):
        m = np.zeros((h, w), np.uint8) if m is None else m
        cv2.fillPoly(m, [fx(L)], 255, cv2.LINE_AA, 4)
        return m

    def pone(im, t, m, f=1.):
        a = m.astype(np.float32)[..., None] / 255 * f
        return im * (1 - a) + t * a

    im = T['pas'][:h, :w] + nube(x0, y0, w, h, e, 260, 5.) + nube(x0, y0, w, h, e, 70, 2.4)
    seco = np.clip(nube(x0, y0, w, h, e, 150, 1.) - .35, 0, 1) * .5
    im = im * (1 - seco * .35) + np.array([124, 118, 74], np.float32) * seco * .35
    asf, con = T['asf'][:h, :w] + nube(x0, y0, w, h, e, 120, 3.), T['con'][:h, :w] + nube(x0, y0, w, h, e, 90, 4.)
    ta = [t for t in geo['taxi'] if any(x0 - 200 < p[0] < x1 + 200 and y0 - 200 < p[1] < y1 + 200 for p in t['pts'])]
    an = lambda t: max(23, min(60, t.get('w') or 23)) * 2
    gs = [geo['pos'][i] for i in ('G8', 'G9', 'G5', 'G6', 'G2', 'G3', 'G4', 'G7')]
    casco = cv2.convexHull(np.array([[g['x'], g['y']] for g in gs], np.float32)).reshape(-1, 2).tolist()

    # bermas, calles y pistas
    m = np.zeros((h, w), np.uint8)
    for t in ta:
        lin(t['pts'], an(t) + 30, m)
    im = pone(im, asf * .86 + 6, m)
    pi = np.zeros((h, w), np.uint8)
    for a, b in (('14L', '32R'), ('14R', '32L')):
        lin([geo['rw'][a], geo['rw'][b]], 120, m); lin([geo['rw'][a], geo['rw'][b]], 90, pi)
    im = pone(im, asf * .86 + 6, m)
    im = pone(im, asf * .66 + np.array([-2, 0, 6], np.float32), pi)
    m = np.zeros((h, w), np.uint8)
    for t in ta:
        lin(t['pts'], an(t), m)
    im = pone(im, asf + 6, m)

    # plataforma de las G: losas de concreto
    pl = np.zeros((h, w), np.uint8)
    lin(casco + casco[:1], 150, pl); pol(casco, pl); pol(G['plata'], pl)
    pol(G['recinto'], pl)
    borde = cv2.dilate(pl, np.ones((max(3, int(14 * e)),) * 2, np.uint8))
    im = pone(im, asf * .9 + 4, borde)
    im = pone(im, con, pl)
    # juntas de las losas cada 7,5 m, en la dirección de la plataforma
    ju = np.zeros((h, w), np.uint8)
    d = np.array(G['hangar'][1], float) - G['hangar'][0]; d /= np.hypot(*d); n = np.array([-d[1], d[0]])
    c0 = np.array([1640., 850.])
    if e >= 1:
        for i in range(-60, 61):
            for u, v in ((d, n), (n, d)):
                lin([c0 + v * i * 15 - u * 900, c0 + v * i * 15 + u * 900], .3, ju)
        ju = cv2.min(ju, pl)
        im = pone(im, np.array([92, 92, 88], np.float32), ju, .42)
        # huellas de llantas y manchas de aceite donde paran los aviones
        man = np.zeros((h, w), np.float32)
        for g in geo['pos'].items():
            if g[0][0] != 'G':
                continue
            p = np.array([g[1]['x'], g[1]['y']], float)
            for _ in range(7):
                q = (p + rnd.normal(0, 16, 2) - [x0, y0]) * e
                cv2.circle(man, tuple(int(v) for v in q), int(rnd.uniform(2, 6) * e), float(rnd.uniform(.2, .5)), -1)
        im = im * (1 - cv2.GaussianBlur(man, (0, 0), 2.6 * e)[..., None] * .45)

    # hangar de la G2 (se ve el piso, porque el avión va adentro) y muro del recinto de pruebas de la G1
    ha = pol(G['hangar'])
    som = np.roll(np.roll(ha, int(9 * e), 0), int(7 * e), 1)
    im = im * (1 - cv2.GaussianBlur(som, (0, 0), 1.6 * e)[..., None] / 255 * .42)
    im = pone(im, T['con'][:h, :w] * .5 + 98, ha)
    if e >= 1:
        ce = np.zeros((h, w), np.uint8)
        H = [np.array(q, float) for q in G['hangar']]
        for i in range(1, 12):  # cerchas del techo, tenues
            lin([H[0] + (H[1] - H[0]) * i / 12, H[3] + (H[2] - H[3]) * i / 12], 1., ce)
        im = pone(im, np.array([150, 154, 158], np.float32), ce, .4)
    mu = np.zeros((h, w), np.uint8)
    lin([G['hangar'][3]] + G['hangar'][:3], 5, mu)
    lin(G['recinto'], 7, mu)
    som = np.roll(np.roll(mu, int(5 * e), 0), int(4 * e), 1)
    im = im * (1 - som[..., None] / 255 * .35)
    im = pone(im, np.array([216, 219, 222], np.float32), mu)

    # pintura: ejes amarillos, borde doble y pistas
    ej = np.zeros((h, w), np.uint8)
    for t in ta:
        lin(t['pts'], .7 if e >= 1 else 1., ej)
    im = pone(im, np.array([28, 28, 28], np.float32), cv2.dilate(ej, np.ones((3, 3), np.uint8)), .35 if e >= 1 else 0)
    im = pone(im, np.array([206, 160, 44], np.float32), ej, .95 if e >= 1 else .5)
    # pistas: bordes y eje
    bl = np.zeros((h, w), np.uint8)
    for a, b in (('14L', '32R'), ('14R', '32L')):
        A, B = np.array(geo['rw'][a], float), np.array(geo['rw'][b], float); L = np.hypot(*(B - A)); u = (B - A) / L; v = np.array([-u[1], u[0]])
        for q in (-43, 43):
            lin([A + v * q, B + v * q], 1.8, bl)
        for q in np.arange(60, L - 60, 100):
            lin([A + u * q, A + u * (q + 60)], 1.8, bl)
    im = pone(im, np.array([206, 208, 210], np.float32), bl, .8 if e >= 1 else .3)
    if e >= 1:
        ca = np.zeros((h, w), np.uint8)
        cv2.drawContours(ca, cv2.findContours((pl > 127).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], -1, 255, max(1, int(.7 * e)), cv2.LINE_AA)
        im = pone(im, np.array([190, 60, 48], np.float32), ca, .55)
        # línea de guía de cada puesto, de la calle a la nariz, y barra de parada
        gu = np.zeros((h, w), np.uint8)
        for k, g in geo['pos'].items():
            if k[0] != 'G' or k in ('G1', 'G2'):
                continue
            r = math.radians(g['rot'] - 90); u = np.array([math.cos(r), math.sin(r)]); v = np.array([-u[1], u[0]]); p = np.array([g['x'], g['y']], float)
            lin([p - u * 62, p + u * 44], .8, gu)
            lin([p + u * 40 - v * 5, p + u * 40 + v * 5], 1.2, gu)
        im = pone(im, np.array([214, 166, 40], np.float32), gu)
    return np.clip(im, 0, 255).astype(np.uint8)


if __name__ == '__main__':
    pas, asf, con = muestras()
    # 1. relleno de todo el mapa, debajo de la foto
    W, H = geo['W'], geo['H']
    e = .25
    red = lambda L: [cv2.resize(q, None, fx=.125 * 4, fy=.125 * 4, interpolation=cv2.INTER_AREA) for q in L]
    w, h = int(W * e) + 2, int(H * e) + 2
    T = {k: teje(red(L), w, h, 56, 24) for k, L in (('pas', pas), ('asf', asf), ('con', con))}
    im = pinta(0, 0, W, H, e, T).astype(np.float32)
    h, w = im.shape[:2]
    # hacia el borde del mapa se funde con un verde parejo, que es el color de fondo de la página
    d = np.minimum(np.minimum(*np.meshgrid(np.minimum(np.arange(w), w - 1 - np.arange(w)), np.minimum(np.arange(h), h - 1 - np.arange(h)))) / e / 700, 1)[..., None]
    im = im * d + np.array([72, 72, 32]) * (1 - d)
    # va encima de la foto, y solo tapa donde no hay: el borde se funde a lo largo de 50 m
    hay = np.zeros((h, w), np.uint8)
    n0 = np.array(Image.open(P + 'n0.webp').convert('RGBA'))[..., 3]
    q = n0[:h, :w - 128]; hay[:q.shape[0], 128:128 + q.shape[1]] = q
    solido = lambda m, r: cv2.erode((m > 250).astype(np.uint8), np.ones((r, r), np.uint8))
    funde = lambda m, e: np.clip(1 - cv2.distanceTransform(m, cv2.DIST_L2, 5) / e / 100, 0, 1)
    al = funde(cv2.copyMakeBorder(solido(hay, 3), 1, 1, 1, 1, cv2.BORDER_REPLICATE), e)[1:-1, 1:-1]
    Image.fromarray(np.dstack([im, al * 255]).astype(np.uint8)).save(OUT + 'r0.webp', quality=52, alpha_quality=70, method=6)
    # 2. la esquina noroccidental a 25 cm, en cuadros de 256 m como los de la foto
    x0, y0, x1, y1, e = 0, 0, 4096, 2560, 2
    w, h = (x1 - x0) * e, (y1 - y0) * e
    T = {k: teje(L, w, h) for k, L in (('pas', pas), ('asf', asf), ('con', con))}
    im = pinta(x0, y0, x1, y1, e, T)
    hay = np.zeros((h, w), np.uint8)
    for i, j in IND:
        if i < x1 // 512 and j < y1 // 512:
            hay[j * 1024:j * 1024 + 1024, i * 1024:i * 1024 + 1024] = cuadro(i, j)[..., 3]
    al = funde(solido(hay, 9), e)
    sale = []
    for f in os.listdir(OUT):
        if f != 'r0.webp':
            os.remove(OUT + f)
    for j in range(y1 // 512):
        for i in range(x1 // 512):
            c = np.s_[j * 1024:j * 1024 + 1024, i * 1024:i * 1024 + 1024]
            if al[c].max() < .02:
                continue
            o = np.dstack([im[c], (al[c] * 255).astype(np.uint8)]) if al[c].min() < 1 else im[c]
            Image.fromarray(o).save(f'{OUT}r{i}_{j}.webp', quality=44, alpha_quality=70, method=6)
            sale.append([i, j])
    q = json.load(io.open(R + 'datos/piso.json', encoding='utf-8'))
    q['r'] = sale
    q['vr'] = hashlib.md5(b''.join(open(OUT + f, 'rb').read() for f in sorted(os.listdir(OUT)))).hexdigest()[:8]
    io.open(R + 'datos/piso.json', 'w', encoding='utf-8').write(json.dumps(q, separators=(',', ':')))
    print(len(sale), 'cuadros ·', sum(os.path.getsize(OUT + f) for f in os.listdir(OUT)) // 1024, 'KB')
