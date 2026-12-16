# -*- coding: utf-8 -*-
"""Rehace datos/geo_mapa.json y datos/reglas.json a partir de lo que exporta la
aplicación original (la v1 del mapa de PSN).

La v1 guarda dentro de `emb.json` las posiciones que se movieron a mano
(`psn_v30_pos`) y los cambios de reglas (`psn_v29_rules`).  Si se copia el archivo
base sin aplicar eso, las PSN quedan donde estaban antes de acomodarlas.

Para actualizar los datos:
  1. Copia de la aplicación original emb.json, geo_mapa.json y reglas.json
     a datos/fuente/
  2. python3 -I herramientas/exportar.py
  3. node herramientas/armar.mjs   (vuelve a armar dist/)

Uso: python3 -I herramientas/exportar.py
"""
import io, json, os

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'
FUENTE = R + 'datos/fuente/'
DESTINO = R + 'datos/'


def leer(p):
    return json.load(io.open(FUENTE + p, encoding='utf-8'))


def guardar(obj, ruta):
    io.open(ruta, 'w', encoding='utf-8').write(json.dumps(obj, ensure_ascii=False, separators=(',', ':')))


def guardado(claves, nombre):
    if nombre not in claves:
        return {}
    v = claves[nombre]
    return (json.loads(v) if isinstance(v, str) else v) or {}


claves = leer('emb.json').get('keys', {})

geo = leer('geo_mapa.json')
cambiadas = 0
for psn, d in guardado(claves, 'psn_v30_pos').get('geo', {}).items():
    antes = geo['pos'].get(psn, {})
    if antes.get('x') != d.get('x') or antes.get('y') != d.get('y') or antes.get('rot') != d.get('rot'):
        cambiadas += 1
    geo['pos'][psn] = {**antes, **d}

reglas = leer('reglas.json')
g = guardado(claves, 'psn_v29_rules')
if g.get('rules'):
    reglas['rules'] = g['rules']
if g.get('pos'):
    reglas['positions'] = g['pos']

guardar(geo, DESTINO + 'geo_mapa.json')
guardar(reglas, DESTINO + 'reglas.json')
print('posiciones del mapa real corregidas con lo guardado:', cambiadas,
      '· reglas:', len(reglas['rules']), '· posiciones:', len(reglas['positions']))
