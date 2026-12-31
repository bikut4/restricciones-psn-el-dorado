# -*- coding: utf-8 -*-
"""Trae los aviones del modelo 3D del mapa grande, vistos desde arriba, a datos/aviones.json; y sus medidas y nombres a datos/flota.json.
Abre la página de restricciones del mapa grande, le pide la imagen de cada modelo (la misma que ella dibuja) y la guarda pequeña.
Uso: python3 -I herramientas/aviones.py http://127.0.0.1:PUERTO/   (la dirección de una copia de mapa-psn-el-dorado-ocupacion; pide playwright, pillow y numpy)
Si allá cambian los modelos (52b1-sim-aviones.js) o las medidas (02-aeronaves.js), córrelo otra vez."""
import base64, io, json, os, sys
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'
PXM, TOPE, CALIDAD = 6, 420, 62
JS = """async(m)=>{const a=avDe(m,null);let r=null;for(let i=0;i<400&&!r;i++){r=__avv.imagen('',m,false);if(!r)await new Promise(q=>setTimeout(q,60));}
 if(!r)return null;const b=await(await fetch(r.u)).blob();return await new Promise(q=>{const f=new FileReader();f.onload=()=>q([a.k,r.lado,f.result.split(',')[1]]);f.readAsDataURL(b);});}"""
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    q = b.new_page(viewport={'width': 700, 'height': 500})
    q.route('**/*', lambda r: r.continue_() if r.request.url.startswith(sys.argv[1]) and '/piso/' not in r.request.url else r.abort())
    q.goto(sys.argv[1] + 'restricciones/')
    q.wait_for_function("window.__avv&&typeof DATA!=='undefined'")
    F = q.evaluate("""()=>{const S=new Set([...Object.keys(ACFT).filter(k=>!/_/.test(k)),...Object.keys(ENVERG),...Object.values(DATA.models).flat()]),o={acft:{},enverg:{},env_std:ENV_STD,nombres:{}};
      for(const m of S){const d=avDe(m,null).d;o.acft[m]=d;o.enverg[m]=+d.b.toFixed(1);const n=nomAvion(m);if(n!==m)o.nombres[m]=n;}return o;}""")
    sale, de, hechas = [], {}, {}
    for m in F['acft']:
        r = q.evaluate(JS, m)
        if not r:
            sys.exit('sin imagen: ' + m)
        k, lado, d = r
        if k in hechas:
            de[m] = hechas[k]; continue
        im = Image.open(io.BytesIO(base64.b64decode(d))).convert('RGBA')
        n = min(TOPE, round(lado * PXM))
        im = im.resize((n, n), Image.LANCZOS)
        A = np.array(im.resize((160, 160), Image.LANCZOS)).astype(int)
        # la misma forma a otra escala (737 y 737 con otra letra) usa la misma imagen
        igual = next((i for i, s in enumerate(sale) if abs(s[0] - lado) < 2.5 and np.abs(s[2] - A).mean() < 1.6), None)
        if igual is None:
            f = io.BytesIO(); im.save(f, 'WEBP', quality=CALIDAD, alpha_quality=80, method=6)
            sale.append((round(lado, 2), f.getvalue(), A)); igual = len(sale) - 1
        hechas[k] = de[m] = igual
    b.close()
g = lambda o, r: io.open(R + 'datos/' + r, 'w', encoding='utf-8').write(json.dumps(o, ensure_ascii=False, separators=(',', ':')))
# el lado de cada imagen es max(largo, envergadura) × 1,10, como en 52b3-aviones-vivo.js
g({'de': de, 'im': [base64.b64encode(s[1]).decode() for s in sale]}, 'aviones.json')
g(F, 'flota.json')
print(len(de), 'modelos ·', len(sale), 'imágenes ·', os.path.getsize(R + 'datos/aviones.json') // 1024, 'KB')
