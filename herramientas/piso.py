# -*- coding: utf-8 -*-
"""Rehace datos/piso.json: qué cuadros tiene la foto aérea del mapa grande, los puentes recogidos y los puntos de parada.
Uso: python3 -I herramientas/piso.py <carpeta de mapa-psn-el-dorado-ocupacion>   (córrelo si allá cambia la foto)"""
import io, json, os, re, sys

M = sys.argv[1].rstrip('/') + '/'
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'
leer = lambda p: json.load(io.open(M + p, encoding='utf-8'))
fp, pu, ma = leer('data/foto_piso.json'), leer('data/puentes.json'), leer('data/martillos.json')
v = re.search(r"\"v\":\"([0-9a-f]{8})\"", io.open(M + 'restricciones/index.html', encoding='utf-8').read()).group(1)
x = lambda a: round(a + 3500, 1)
y = lambda a: round(a + 2150, 1)
anc = lambda q: max(a[0] for a in q) - min(a[0] for a in q)
sal = {
    'v': v, 'a': fp['a'], 'b': fp['b'],
    'pu': [[x(p['r'][0]), y(p['r'][1]), x(p['c'][0]), y(p['c'][1])] for p in pu['puentes']],
    'br': [[[x(a), y(b)] for a, b in q[0]] for q in pu['brazos'] if q[1] == 2 and len(q[0]) == 4 and anc(q[0]) < 16],
    'ma': {k: [q[0], q[1], q[2], [t[0] for t in q[5]]] for k, q in ma.items() if q[5]},
}
try:  # lo de la zona G (herramientas/zona_g.py) se conserva
    sal.update({k: q for k, q in json.load(io.open(R + 'datos/piso.json', encoding='utf-8')).items() if k in ('r', 'vr')})
except OSError:
    pass
io.open(R + 'datos/piso.json', 'w', encoding='utf-8').write(json.dumps(sal, separators=(',', ':')))
print('piso.json', os.path.getsize(R + 'datos/piso.json'), 'versión', v)
