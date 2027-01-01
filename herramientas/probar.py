# -*- coding: utf-8 -*-
"""Prueba de humo y medición de la versión nueva.
Uso: python3 -I herramientas/probar.py [--shot] [--cpu 4]"""
import os, sys, struct, zlib, random, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'
SHOT = '--shot' in sys.argv
CPU = float(sys.argv[sys.argv.index('--cpu') + 1]) if '--cpu' in sys.argv else 4.0

def tesela(n=256):
    random.seed(7); filas = b''
    for y in range(n):
        f = bytearray([0])
        for x in range(n):
            v = 90 + ((x * 7 + y * 13) % 40) + random.randint(0, 25)
            f += bytes([v, min(255, v + 18), 80 + ((x + y) % 30)])
        filas += bytes(f)
    def ch(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', n, n, 8, 2, 0, 0, 0))
            + ch(b'IDAT', zlib.compress(filas, 6)) + ch(b'IEND', b''))
PNG = tesela()

# servidor local para la versión instalable
Handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=R + 'dist/app')
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(('127.0.0.1', 8761), Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

VPS = [('telefono', {'width': 390, 'height': 800}, True),
       ('horizontal', {'width': 880, 'height': 420}, True),
       ('computador', {'width': 1440, 'height': 900}, False)]

MED = "(()=>{window.__f=[];const rec=t=>{window.__f.push(t);window.__raf=requestAnimationFrame(rec)};window.__raf=requestAnimationFrame(rec);})()"
STAT = """(()=>{const f=window.__f;cancelAnimationFrame(window.__raf);const d=[];
for(let i=1;i<f.length;i++)d.push(f[i]-f[i-1]);d.sort((a,b)=>a-b);const n=d.length;
return{mediana:n?+d[n>>1].toFixed(1):0,peor:n?+d[n-1].toFixed(1):0,lentos:d.filter(x=>x>33).length};})()"""

fallos = []
with sync_playwright() as p:
    b = p.chromium.launch(args=['--force-device-scale-factor=1'])
    for nombre, vp, tactil in VPS:
        c = b.new_context(viewport=vp, has_touch=tactil)
        pg = c.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: m.type == 'error' and 'net::' not in m.text and errs.append(m.text[:160]))
        red = []
        def foto(r): red.append(r.request.url); r.fulfill(status=200, content_type='image/png', body=PNG)
        c.route('https://**/*', foto)
        t0 = pg.evaluate("Date.now()") if False else None
        pg.goto('file://' + R + 'dist/index.html')
        pg.wait_for_function("document.getElementById('carga').hidden===true", timeout=120000)
        listo = pg.evaluate("document.getElementById('estado').textContent")
        n = pg.evaluate("RED ? RED.n : 0")
        # selección y motor
        pg.evaluate("EST.seleccion.clear();EST.seleccion.add(RED.indice.get('38'));recalcular();pintarHoja();marcarSucio()")
        pg.wait_for_timeout(200)
        afecta = pg.evaluate("AFECTADAS.size")
        # elegir un avión y ver dónde cabe
        pg.evaluate("elegirAvion('744',-1)")
        pg.wait_for_timeout(250)
        caben744 = pg.evaluate("CABEN.size")
        pg.evaluate("elegirAvion(null,1)")
        pg.wait_for_timeout(200)
        cabenC = pg.evaluate("CABEN.size")
        pg.evaluate("elegirAvion(null,-1)")
        # la pregunta inversa
        inverso = pg.evaluate("quienAfectaA(RED.indice.get('38')).length")
        # la E15: tocarla abre el selector de sus cinco variantes y no elige nada todavía
        pg.evaluate("EST.seleccion.clear();recalcular();tocarMapa(RED.indice.get('E15'))")
        e15 = pg.evaluate("[!document.getElementById('e15').hidden, document.querySelectorAll('#e15Lista button').length, EST.seleccion.size]")
        pg.evaluate("document.querySelector('#e15Lista button:nth-child(2)').click()")
        e15 += [pg.evaluate("[...EST.seleccion].map(p=>RED.ids[p]).join()")]
        pg.evaluate("limpiarSeleccion()")
        e15ok = e15 == [True, 5, 0, 'E15A']
        # el editor de restricciones: una regla nueva cambia lo que cierra la 38, y se puede quitar
        reglas = pg.evaluate("""(()=>{const a=RED.m;REGLAS.push({source:'38',target:'45',condition:'Any',effect:'X'});aplicarReglas();
          EST.seleccion.clear();EST.seleccion.add(RED.indice.get('38'));afectadasFirma='';recalcular();const c=AFECTADAS.size;
          REGLAS.pop();aplicarReglas();EST.seleccion.clear();recalcular();
          return [a,c,RED.m,describirRegla({source:'38',target:'37',condition:'Any',effect:'X'})]})()""")
        reglasok = reglas[:3] == [153, 4, 153] and reglas[3].startswith('Mientras la 38')
        e15ok = e15ok and reglasok
        sinred = not red          # al abrir y al consultar no se pide nada
        # las G: con la G6 ocupada las demás salen por la G4; con las dos ocupadas no se mueven
        g = pg.evaluate("""(()=>{const q=(...s)=>{EST.seleccion.clear();s.forEach(i=>EST.seleccion.add(RED.indice.get(i)));recalcular();return ['G2','G3','G9'].map(i=>{const z=SALIDAS.get(RED.indice.get(i));return z?+z.der+''+ +z.izq:'-'}).join()};
          return [q('G6'),q('G4'),q('G4','G6')]})()""")
        # si la condición nombra todos los grupos de ese tamaño que la posición admite, es un cierre seguro
        seguro = pg.evaluate("""(()=>{EST.seleccion.clear();EST.seleccion.add(RED.indice.get('37'));elegirAvion(null,4);return AFECTADAS.get(RED.indice.get('35')).efecto})()""")
        pg.evaluate("elegirAvion(null,-1);limpiarSeleccion()")
        # la foto y el mapa real; una búsqueda deja a la vista la elegida y las que cierra
        pg.evaluate("if(EST.vista!=='real')document.getElementById('btnVista').click();document.querySelector('[data-capa=fondo]').click()")
        pg.fill('#buscar', '38'); pg.press('#buscar', 'Enter'); pg.wait_for_timeout(900)
        dentro = pg.evaluate("""(()=>{const l=libre();return [...EST.seleccion,...AFECTADAS.keys()].every(p=>{const x=(PX[p]-CAM.cx)*CAM.k+CAM.vw/2,y=(PY[p]-CAM.cy)*CAM.k+CAM.vh/2;return x>l.x0&&x<l.x1&&y>l.y0&&y<l.y1})})()""")
        cuadros = pg.evaluate("document.querySelectorAll('#fondoCapa img').length")
        # en el teléfono la hoja se sube con el dedo y nada tapa lo que se lee
        hoja = True
        if nombre == 'telefono':
            q = pg.query_selector('#hojaAgarre').bounding_box(); a0 = pg.evaluate("$('hoja').offsetHeight")
            pg.mouse.move(120, q['y'] + 20); pg.mouse.down(); pg.mouse.move(120, q['y'] - 120, steps=4); pg.mouse.up()
            hoja = pg.evaluate("$('hoja').offsetHeight") > a0 + 100 and pg.evaluate("getComputedStyle($('appMenu')).display") == 'none'
        pg.evaluate("limpiarSeleccion();document.querySelector('[data-s=t2]').click()"); pg.wait_for_timeout(500)
        nuevo = [sinred, g == ['00,01,01', '10,10,10', '00,00,00'], seguro == 1, dentro, cuadros > 1, hoja, pg.evaluate("isFinite(CAM.k)&&document.documentElement.scrollWidth<=innerWidth")]
        if not all(nuevo): e15ok = False; e15 = ['nuevo', nuevo, g, seguro, red[:2]]
        # la zona G: su piso no está en la foto, sale de la carpeta propia; y los aviones son los del modelo 3D
        pg.evaluate("CAM.cx=1640;CAM.cy=850;CAM.k=1;marcarSucio();window.__fondoCam()")
        pg.wait_for_timeout(500)
        g = pg.evaluate("[puestos.r.size,!!relleno,[...MODELOS3D.values()].filter(Boolean).length,Object.keys(AVIONES.de).filter(m=>!AVIONES.im[AVIONES.de[m]]).length,[...RED.catDeModelo.keys()].filter(m=>!(m in AVIONES.de)||!FLOTA.acft[m]).length]")
        if g[0] < 1 or not g[1]: fallos.append(nombre + ': la zona G queda sin piso')
        if g[2] < 1 or g[3] or g[4]: fallos.append(nombre + ': aviones sin imagen o sin medida ' + str(g))
        pg.evaluate("document.querySelector('[data-capa=fondo]').click();document.getElementById('btnVista').click()")
        ok = (e15ok and n == 137 and afecta == 3 and 0 < caben744 < 60 and cabenC > 80 and inverso > 0 and not errs)
        print(('OK  ' if ok else 'FALLA') + '  %-11s %s · cierra=%d · la cierran=%d · cabe el 744 en %d · cat C en %d · E15 %s %s' % (
            nombre, listo, afecta, inverso, caben744, cabenC, 'bien' if e15ok else 'mal ' + str(e15), ('errores:' + str(errs[:2]) if errs else '')))
        if not ok: fallos.append(nombre)
        if SHOT:
            pg.evaluate("elegirAvion('744',-1);irA(PX[RED.indice.get('38')],PY[RED.indice.get('38')],0.5,0)")
            pg.wait_for_timeout(900)
            pg.screenshot(path=R + 'dist/_vista_%s.png' % nombre)
            pg.evaluate("abrir('avion',true);pintarAvion()")
            pg.wait_for_timeout(600)
            pg.screenshot(path=R + 'dist/_avion_%s.png' % nombre)
            pg.evaluate("abrir('avion',false);elegirAvion(null,-1)")
        c.close()

    # la versión instalable, servida por http.  Se bloquea el service worker para que las
    # teselas falsas lleguen a la página; que el worker se registre se comprueba aparte.
    c = b.new_context(viewport={'width': 1440, 'height': 900}, service_workers='block')
    pg = c.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    c.route('**/simulacion/piso/**', lambda r: r.fulfill(status=200, content_type='image/png', body=PNG))
    pg.goto('http://127.0.0.1:8761/')
    pg.wait_for_function("document.getElementById('carga').hidden===true", timeout=120000)
    nApp = pg.evaluate("RED ? RED.n : 0")
    sw = pg.evaluate("!!navigator.serviceWorker")
    print(('OK  ' if (nApp == 137 and not errs) else 'FALLA') + '  app instalable  posiciones=%d · serviceWorker=%s %s' % (
        nApp, sw, ('errores:' + str(errs[:2]) if errs else '')))
    if nApp != 137 or errs: fallos.append('app')

    # medición de fluidez, con el procesador frenado
    cdp = c.new_cdp_session(pg)
    pg.goto('file://' + R + 'dist/index.html')
    pg.wait_for_function("document.getElementById('carga').hidden===true", timeout=120000)
    pg.evaluate("if(EST.vista!=='real')document.getElementById('btnVista').click()")
    pg.wait_for_timeout(400)
    pg.evaluate("CAM.k=1.2;CAM.cx=MUNDO.w*0.5;CAM.cy=MUNDO.h*0.45;marcarSucio();if(window.__fondoCam)window.__fondoCam()")
    pg.wait_for_timeout(900)
    cdp.send('Emulation.setCPUThrottlingRate', {'rate': CPU})
    pg.wait_for_timeout(300)
    pg.evaluate(MED)
    pg.mouse.move(720, 450); pg.mouse.down()
    for i in range(60): pg.mouse.move(720 - 6 * (i + 1), 450 - 2 * (i + 1))
    pg.mouse.up(); pg.wait_for_timeout(300)
    s = pg.evaluate(STAT)
    print('    arrastre mapa real (CPU %gx): mediana=%.1f ms · peor=%.1f · lentos(>33ms)=%d' % (CPU, s['mediana'], s['peor'], s['lentos']))
    b.close()
srv.shutdown()
print('TODO BIEN' if not fallos else 'FALLARON: ' + ', '.join(fallos))
sys.exit(1 if fallos else 0)
