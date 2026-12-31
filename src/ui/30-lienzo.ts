/* Interfaz · el mapa, dibujado en un lienzo.

   Un solo elemento en la página en vez de casi 7.000.  Dibujar es recorrer arreglos y
   llamar al lienzo; no hay nada que el navegador tenga que medir, ordenar ni comparar.
   Lo que no se ve no se dibuja, y mientras se arrastra se sueltan los rótulos. */

let lienzo: HTMLCanvasElement;
let ctx: CanvasRenderingContext2D;
let GEO: GeoDatos;
let ESQ: Esquema;

/** Coordenadas de cada posición en la vista actual. */
let PX = new Float32Array(0);
let PY = new Float32Array(0);
let PROT = new Float32Array(0);
/** Tamaño del mundo en la vista actual. */
let MUNDO = { w: 3660, h: 1680 };
/** Unidades de mundo por metro. */
let UPM = 2;

const COLOR = {
  fondo: '#eef2f6',
  plataforma: '#b6c2d1', plataformaRem: '#c4b5fd', plataformaCarga: '#c8b79a',
  pista: '#475569', pistaEje: '#f8fafc',
  edificio: '#cbd5e1', edificioBorde: '#94a3b8',
  avion: '#2563eb', avionRemoto: '#7c3aed', avionCerrado: '#dc2626',
  avionElegido: '#16a34a', avionLimitado: '#f59e0b', cabe: '#16a34a',
  borde: '#0b1220',
  texto: '#0f172a', textoHalo: '#ffffff',
  zona: '#f8fafc', zonaBorde: '#e2e8f0',
};

/** v96: los colores del mapa salen de la paleta elegida en el menú de inicio (variables que pone
 *  ESTILO, src/estilo.js). Cada color conserva su papel: contacto, remota, cerrada, elegida, con límite. */
function colorDeTema(): void {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string, d: string): string => (cs.getPropertyValue(n).trim() || d);
  const hx = (c: string): number[] => { let h = c.replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&');
    const n = parseInt(h.slice(0, 6), 16); return isNaN(n) ? [128, 128, 128] : [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const mez = (a: string, b: string, t: number): string => { const x = hx(a), y = hx(b);
    return 'rgb(' + x.map((q, i) => Math.round(q * t + y[i] * (1 - t))).join(',') + ')'; };
  COLOR.fondo = v('--m-fondo', '#eef2f6');
  COLOR.zona = v('--m-zona', '#f8fafc'); COLOR.zonaBorde = v('--m-zona-borde', '#e2e8f0');
  COLOR.edificio = v('--m-edif', '#cbd5e1'); COLOR.edificioBorde = v('--m-edif-borde', '#94a3b8');
  COLOR.avion = v('--m-con', '#2563eb'); COLOR.avionRemoto = v('--m-rem', '#7c3aed');
  COLOR.avionCerrado = v('--m-bad', '#dc2626'); COLOR.avionLimitado = v('--m-warn', '#f59e0b');
  COLOR.avionElegido = v('--m-ok', '#16a34a'); COLOR.cabe = COLOR.avionElegido;
  COLOR.texto = v('--m-texto', '#0f172a'); COLOR.textoHalo = v('--m-halo', '#ffffff');
  COLOR.plataforma = mez(v('--m-edif-borde', '#b6c2d1'), COLOR.fondo, 0.7);
  COLOR.plataformaRem = mez(COLOR.avionRemoto, COLOR.fondo, 0.35);
  COLOR.plataformaCarga = mez(COLOR.avionLimitado, COLOR.fondo, 0.35);
}
document.addEventListener('estilo', () => { colorDeTema(); if (ctx) marcarSucio(); });

function iniciarLienzo(c: HTMLCanvasElement, geo: GeoDatos, esq: Esquema): void {
  colorDeTema();
  lienzo = c;
  ctx = c.getContext('2d', { alpha: true })!;
  GEO = geo;
  ESQ = esq;
  aplicarVista();
  ajustarTamano();
}

/* La E15 es un solo puesto con cinco variantes según el avión (E15, E15A…E15D).  En el
   mapa se dibuja UNA, como en la versión original; cuál, depende del avión elegido. */
const E15 = ['E15', 'E15A', 'E15B', 'E15C', 'E15D'];
let E15IDX: number[] = [];
let OCULTA = new Uint8Array(0);

function unificarE15(): void {
  E15IDX = E15.map((id) => RED.indice.get(id) ?? -1).filter((p) => p >= 0);
  if (E15IDX.length < 2) return;
  const base = E15IDX[0];
  for (const p of E15IDX) { PX[p] = PX[base]; PY[p] = PY[base]; PROT[p] = PROT[base]; }
  marcarE15();
}
/** Deja visible la variante que admite el avión elegido, y esconde las demás. */
function marcarE15(): void {
  if (OCULTA.length !== RED.n) OCULTA = new Uint8Array(RED.n);
  if (E15IDX.length < 2) return;
  let elegida = E15IDX[0];
  if (typeof hayAvion === 'function' && hayAvion()) {
    const c = EST.modelo ? RED.catDeModelo.get(EST.modelo) ?? -1 : EST.cat;
    const cabeAqui = E15IDX.filter((p) => cabe(p, c));
    if (cabeAqui.length) elegida = cabeAqui[0];
  }
  const sel = E15IDX.find((p) => EST.seleccion.has(p));
  if (sel !== undefined) elegida = sel;
  for (const p of E15IDX) OCULTA[p] = p === elegida ? 0 : 1;
}

/** Pasa las coordenadas de la vista elegida a los arreglos de dibujo. */
function aplicarVista(): void {
  const n = RED.n;
  PX = new Float32Array(n); PY = new Float32Array(n); PROT = new Float32Array(n);
  const real = EST.vista === 'real';
  const fuente = real ? GEO.pos : ESQ.pos;
  for (let p = 0; p < n; p++) {
    const d = fuente[RED.ids[p]];
    if (!d) continue;
    PX[p] = d.x; PY[p] = d.y; PROT[p] = ((d.rot || 0) * Math.PI) / 180;
  }
  MUNDO = real ? { w: GEO.W, h: GEO.H } : { w: ESQ.W, h: ESQ.H };
  UPM = real ? GEO.S : 1.15;
  unificarE15();
  invalidarFija();
}

let dpr = 1;
/* Mientras se arrastra se dibuja a menos densidad y al soltar se devuelve la nitidez.
   En una pantalla del doble de densidad son cuatro veces menos píxeles por cuadro, y
   eso es lo que decide si el movimiento va a 60 o a 30 por segundo.  Nadie nota la
   diferencia con el mapa en movimiento. */
const densidadPlena = (): number => Math.min(2, window.devicePixelRatio || 1);
const densidadMovil = (): number => Math.min(1.25, densidadPlena());
function fijarDensidad(moviendoAhora: boolean): void {
  const d = moviendoAhora ? densidadMovil() : densidadPlena();
  if (Math.abs(d - dpr) < 0.01) return;
  dpr = d;
  const w = lienzo.clientWidth, h = lienzo.clientHeight;
  lienzo.width = Math.round(w * dpr);
  lienzo.height = Math.round(h * dpr);
  marcarSucio();
}
function ajustarTamano(): void {
  dpr = densidadPlena();
  const w = lienzo.clientWidth, h = lienzo.clientHeight;
  if (lienzo.width !== Math.round(w * dpr) || lienzo.height !== Math.round(h * dpr)) {
    lienzo.width = Math.round(w * dpr);
    lienzo.height = Math.round(h * dpr);
  }
  CAM.vw = w; CAM.vh = h;
  invalidarFija();
  marcarSucio();
}

/* ---------- cámara ---------- */
const CAM = { cx: 0, cy: 0, k: 0.5, vw: 1, vh: 1, kMin: 0.05, kMax: 4 };
let sucio = true;
let cuadro = 0;
const marcarSucio = (): void => {
  sucio = true;
  if (!cuadro) cuadro = requestAnimationFrame(pintar);
};
const aPantalla = (wx: number, wy: number): [number, number] => [
  (wx - CAM.cx) * CAM.k + CAM.vw / 2,
  (wy - CAM.cy) * CAM.k + CAM.vh / 2,
];
const aMundo = (sx: number, sy: number): [number, number] => [
  CAM.cx + (sx - CAM.vw / 2) / CAM.k,
  CAM.cy + (sy - CAM.vh / 2) / CAM.k,
];

/* ---------- dibujo ---------- */

interface Vista { x0: number; y0: number; x1: number; y1: number; }
const visible = (v: Vista, x: number, y: number, r: number): boolean =>
  x + r >= v.x0 && x - r <= v.x1 && y + r >= v.y0 && y - r <= v.y1;

/* ---------- el cuadro ----------
   Se dibuja todo de una, en un solo lienzo.  Medido con el procesador frenado ocho
   veces, el mapa entero cuesta 2 a 4 ms: no vale la pena guardar capas aparte, y una
   lámina grande flotando le sale más cara al navegador que volver a trazar. */
const invalidarFija = (): void => {};

function pintar(): void {
  cuadro = 0;
  if (!sucio) return;
  sucio = false;
  const k = CAM.k;
  const v: Vista = {
    x0: CAM.cx - CAM.vw / 2 / k, y0: CAM.cy - CAM.vh / 2 / k,
    x1: CAM.cx + CAM.vw / 2 / k, y1: CAM.cy + CAM.vh / 2 / k,
  };
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (EST.vista === 'real' && EST.capas.fondo) ctx.clearRect(0, 0, CAM.vw, CAM.vh);
  else { ctx.fillStyle = COLOR.fondo; ctx.fillRect(0, 0, CAM.vw, CAM.vh); }
  ctx.setTransform(k * dpr, 0, 0, k * dpr, (CAM.vw / 2 - CAM.cx * k) * dpr, (CAM.vh / 2 - CAM.cy * k) * dpr);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (EST.vista === 'real') {
    if (EST.capas.plataformas) dibujarPlataformas(v);
    if (EST.capas.edificios && !EST.capas.fondo) dibujarEdificios(v);
    if (EST.capas.pistas && !EST.capas.fondo) dibujarPistas(v);
    dibujarMarcas(v);
  } else {
    dibujarZonas(v);
  }
  dibujarEnlaces(v);
  dibujarAviones(v);
  /* mientras se arrastra no se escriben los rótulos: el texto es lo más caro de dibujar */
  if (EST.capas.rotulos && !EST.moviendo) dibujarRotulos(v);
  if (!EST.moviendo) dibujarSalidas(true);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function dibujarPlataformas(v: Vista): void {
  const r = 38 * UPM;
  if (EST.capas.fondo) return;   /* la foto ya trae el piso */
  ctx.globalAlpha = 0.9;
  for (let p = 0; p < RED.n; p++) {
    if (!visible(v, PX[p], PY[p], r)) continue;
    ctx.beginPath();
    ctx.arc(PX[p], PY[p], r, 0, 6.2832);
    ctx.fillStyle = RED.esCarga[p] ? COLOR.plataformaCarga
      : RED.esRemota[p] ? COLOR.plataformaRem : COLOR.plataforma;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function dibujarPistas(v: Vista): void {
  ctx.globalAlpha = EST.capas.fondo ? 0.62 : 1;
  for (const [a, b] of [['14L', '32R'], ['14R', '32L']]) {
    const A = GEO.rw[a], B = GEO.rw[b];
    if (!A || !B) continue;
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]);
    ctx.strokeStyle = COLOR.pista; ctx.lineWidth = 45 * UPM; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]);
    ctx.strokeStyle = COLOR.pistaEje; ctx.lineWidth = 3 / CAM.k * 1.2;
    ctx.setLineDash([60, 50]); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.globalAlpha = 1;
}

function dibujarEdificios(v: Vista): void {
  ctx.fillStyle = COLOR.edificio;
  ctx.globalAlpha = EST.capas.fondo ? 0.55 : 0.9;
  for (const b of GEO.blds) {
    const pts = b.pts;
    if (!pts || pts.length < 3) continue;
    if (!visible(v, pts[0][0], pts[0][1], 600)) continue;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Puentes de embarque, siempre recogidos, y puntos de parada pintados (los mismos del mapa grande). */
function dibujarMarcas(v: Vista): void {
  const k = CAM.k, S = UPM;
  if (k > 0.1) {
    ctx.lineWidth = Math.min(1.2, k * 1.6) / k; ctx.strokeStyle = '#4b5560'; ctx.lineCap = 'butt';
    ctx.fillStyle = '#c3cad1';
    for (const q of PISO.br) { ctx.beginPath(); q.forEach(([x, y], i) => i ? ctx.lineTo(x * S, y * S) : ctx.moveTo(x * S, y * S)); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    for (const [a, b, c, d] of PISO.pu) {
      if (!visible(v, a * S, b * S, 40 * S)) continue;
      const l = Math.hypot(c - a, d - b);
      ctx.save(); ctx.translate(a * S, b * S); ctx.rotate(Math.atan2(d - b, c - a)); ctx.scale(S, S); ctx.lineWidth /= S;
      ctx.beginPath(); ctx.rect(0, -1.55, l, 3.1); ctx.fillStyle = '#c3cad1'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.rect(l - 0.6, -2.1, 4, 4.2); ctx.fillStyle = '#e4e8ec'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 2.3, 0, 6.2832); ctx.fillStyle = '#aab3bc'; ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }
  if (k > 0.55 && !EST.moviendo) {
    ctx.beginPath();
    for (const id in PISO.ma) {
      const [x, y, h, t] = PISO.ma[id];
      if (!visible(v, x * S, y * S, 60 * S)) continue;
      const c = Math.cos(h * Math.PI / 180), s = Math.sin(h * Math.PI / 180);
      for (const m of t) { const px = x + c * m, py = y + s * m; ctx.moveTo((px + s * 2.3) * S, (py - c * 2.3) * S); ctx.lineTo((px - s * 2.3) * S, (py + c * 2.3) * S); }
    }
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#1c1d1e'; ctx.lineWidth = 3 / k; ctx.stroke();
    ctx.strokeStyle = '#f2b51d'; ctx.lineWidth = 1.6 / k; ctx.stroke();
  }
  ctx.lineCap = 'round';
}

function dibujarZonas(v: Vista): void {
  ctx.lineWidth = 2 / CAM.k;
  for (const z of ESQ.zonas) {
    ctx.fillStyle = COLOR.zona; ctx.strokeStyle = COLOR.zonaBorde;
    ctx.beginPath(); ctx.roundRect(z.x, z.y, z.w, z.h, 18); ctx.fill(); ctx.stroke();
  }
  ctx.fillStyle = COLOR.edificio;
  for (const b of ESQ.edificios) { ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 10); ctx.fill(); }
}

/** Líneas de la posición elegida a cada vecina que cierra o limita. */
function dibujarEnlaces(v: Vista): void {
  dibujarSalidas();
  if (!AFECTADAS.size) return;
  ctx.lineWidth = 5 / CAM.k;
  for (const [psn, a] of AFECTADAS) {
    if (SALIDAS.has(psn)) continue;   /* las G muestran su salida, no una línea hacia la que estorba */
    const ox = PX[a.origen], oy = PY[a.origen], tx = PX[psn], ty = PY[psn];
    if (!visible(v, (ox + tx) / 2, (oy + ty) / 2, Math.abs(ox - tx) / 2 + Math.abs(oy - ty) / 2)) continue;
    ctx.strokeStyle = a.efecto === Efecto.Cerrada ? COLOR.avionCerrado : COLOR.avionLimitado;
    ctx.globalAlpha = 0.55;
    ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(tx, ty); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** La calle entre las dos filas de las G y sus dos salidas, sobre el mapa real (trazado guía: no hay plano público con los ejes). */
const G_DER = [[1728, 920], [1775, 926], [1812, 892], [1850, 862], [1905, 894], [2040, 998]];
const G_EJE = [[1394, 886], [1470, 872], [1550, 897], [1640, 930], [1728, 920]];
const G_IZQ = [[1394, 886], [1372, 930], [1354, 1004], [1308, 996], [1249, 1012], [1200, 1062], [1150, 1110]];
const hayG = (): boolean => [...EST.seleccion].some((p) => /^G[2-9]$/.test(RED.ids[p]));
function dibujarSalidas(letras = false): void {
  if (EST.vista !== 'real' || !hayG()) return;
  const linea = (P: number[][]): void => { ctx.beginPath(); P.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke(); };
  const S = [...EST.seleccion].map((p) => RED.ids[p]), V = [...SALIDAS.values()];
  const libreDer = !S.includes('G6') && (!V.length || V.some((q) => q.der)), libreIzq = !S.includes('G4') && (!V.length || V.some((q) => q.izq));
  ctx.lineWidth = Math.max(9, 4 / CAM.k); ctx.strokeStyle = COLOR.avionLimitado; ctx.globalAlpha = 0.35; if (!letras) linea(G_EJE);
  ctx.globalAlpha = 0.9;
  for (const [P, si, t] of [[G_DER, libreDer, 'Salida por G6'], [G_IZQ, libreIzq, 'Salida por G4']] as [number[][], boolean, string][]) {
    ctx.strokeStyle = si ? COLOR.avionElegido : COLOR.avionCerrado; ctx.fillStyle = ctx.strokeStyle;
    if (!letras) { ctx.setLineDash(si ? [] : [16, 14]); linea(P); ctx.setLineDash([]); }
    const [x, y] = P[P.length - 1], [a, b] = P[P.length - 2], h = 15 / CAM.k;
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(y - b, x - a)); ctx.beginPath();
    if (si) { ctx.moveTo(h, 0); ctx.lineTo(-h * 0.6, -h * 0.8); ctx.lineTo(-h * 0.6, h * 0.8); ctx.closePath(); ctx.fill(); }
    else { ctx.moveTo(-h / 2, -h / 2); ctx.lineTo(h / 2, h / 2); ctx.moveTo(h / 2, -h / 2); ctx.lineTo(-h / 2, h / 2); ctx.stroke(); }
    ctx.restore();
    if (!letras) continue;
    ctx.font = `800 ${13 / CAM.k}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 5 / CAM.k; ctx.strokeStyle = COLOR.textoHalo;
    const tx = t + (si ? ' ✓' : ' ✕'), yy = y + 26 / CAM.k, m = CAM.vw / 2 / CAM.k - 62 / CAM.k, xx = Math.max(CAM.cx - m, Math.min(CAM.cx + m, x));
    ctx.strokeText(tx, xx, yy); ctx.fillText(tx, xx, yy);
    ctx.lineWidth = Math.max(9, 4 / CAM.k);
  }
  ctx.globalAlpha = 1;
}

function colorDe(p: number): string {
  if (EST.seleccion.has(p)) return COLOR.avionElegido;
  const a = AFECTADAS.get(p), q = SALIDAS.get(p);
  if (q && !q.der && !q.izq) return COLOR.avionCerrado;
  if (a) return a.efecto === Efecto.Cerrada || a.efecto === Efecto.CerradaCondicional ? COLOR.avionCerrado : COLOR.avionLimitado;
  return RED.esContacto[p] ? COLOR.avion : COLOR.avionRemoto;
}

function dibujarAviones(v: Vista): void {
  const conAvion = hayAvion();
  const radioMax = 80 * UPM;        /* ningún avión pasa de eso: sirve para descartar rápido */
  /* encima van las afectadas y de último la elegida: así ninguna vecina las tapa */
  const orden: number[] = [];
  for (let p = 0; p < RED.n; p++) if (!AFECTADAS.has(p) && !SALIDAS.has(p) && !EST.seleccion.has(p)) orden.push(p);
  for (const p of new Set([...SALIDAS.keys(), ...AFECTADAS.keys()])) if (!EST.seleccion.has(p)) orden.push(p);
  orden.push(...EST.seleccion);
  for (const p of orden) {
    if (OCULTA[p]) continue;
    if (!visible(v, PX[p], PY[p], radioMax)) continue;
    const modelo = modeloParaPosicion(p);
    const b = envergaduraDe(p, modelo);
    const entra = !conAvion || CABEN.has(p);
    const color = colorDe(p);

    if (conAvion && !entra && EST.atenuarNoCaben && !EST.seleccion.has(p) && !AFECTADAS.has(p))
      ctx.globalAlpha = 0.16;

    /* envergadura en pantalla: decide qué estampa se pega */
    const pxEnv = b * UPM * CAM.k;
    const escalon = escalonDe(pxEnv);
    ctx.save();
    ctx.translate(PX[p], PY[p]);
    ctx.rotate(PROT[p]);
    const marca: Marca = EST.seleccion.has(p) ? 'elegida' : AFECTADAS.has(p) || color === COLOR.avionCerrado ? 'fuerte' : 'suave';
    const e = estampaDe(modelo, color, marca, escalon);
    const lado = (e.lado / escalon) * b * UPM;     /* del escalón al tamaño real del mundo */
    ctx.drawImage(e.lienzo, -lado / 2, -lado / 2, lado, lado);
    ctx.restore();

    if (conAvion && entra && !EST.seleccion.has(p) && !AFECTADAS.has(p)) {
      ctx.beginPath();
      ctx.arc(PX[p], PY[p], 30 * UPM, 0, 6.2832);
      ctx.strokeStyle = COLOR.cabe;
      ctx.lineWidth = 3 / CAM.k;
      ctx.globalAlpha = 0.85;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

function dibujarRotulos(v: Vista): void {
  const px = (CAM.vw < 700 ? 15 : 17) / CAM.k;
  if (px > 120) return;                    /* tan lejos que no se leería */
  ctx.font = `800 ${px}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4.5 / CAM.k;
  ctx.strokeStyle = COLOR.textoHalo;
  ctx.fillStyle = COLOR.texto;
  /* la E15 se rotula con la variante elegida, o solo «E15» si no hay ninguna */
  const e15Elegidas = E15IDX.filter((q) => EST.seleccion.has(q)).map((q) => RED.ids[q]);
  const rotuloE15 = e15Elegidas.length ? e15Elegidas.join(' + ') : 'E15';
  /* primero las elegidas y las afectadas; un número que se montaría sobre otro no se escribe */
  const orden = [...EST.seleccion, ...AFECTADAS.keys()], ya = new Set(orden), puestosR: number[] = [];
  for (let p = 0; p < RED.n; p++) if (!ya.has(p)) orden.push(p);
  for (const p of orden) {
    if (OCULTA[p]) continue;
    /* el número va justo debajo del avión dibujado, no encima */
    const mod = modeloParaPosicion(p), sil = silueta(mod), env = envergaduraDe(p, mod);
    const alto = Math.max(Math.abs(Math.cos(PROT[p])) * sil.l / sil.b, Math.abs(Math.sin(PROT[p]))) * 0.5 * env;
    const y = PY[p] + Math.max(20, alto) * UPM + px * 0.62;
    if (!visible(v, PX[p], y, 40 * UPM)) continue;
    const t = E15IDX.includes(p) ? rotuloE15 : RED.ids[p];
    const an = t.length * px * 0.62, al = px * 0.95;
    let choca = false;
    for (let i = 0; i < puestosR.length && !choca; i += 3) choca = Math.abs(puestosR[i] - PX[p]) < (puestosR[i + 2] + an) / 2 && Math.abs(puestosR[i + 1] - y) < al;
    if (choca) continue;
    puestosR.push(PX[p], y, an);
    ctx.strokeText(t, PX[p], y);
    /* el número de la posición elegida va en verde, como el avión */
    const elegida = EST.seleccion.has(p) || (E15IDX.includes(p) && e15Elegidas.length > 0);
    ctx.fillStyle = elegida ? COLOR.avionElegido : COLOR.texto;
    ctx.fillText(t, PX[p], y);
    const q = SALIDAS.get(p);
    if (q && !(q.der && q.izq)) {
      const s = q.der ? 'por G6 →' : q.izq ? 'por G4 ↙' : 'no se mueve', yy = y + px * 1.05;
      ctx.font = `800 ${px * 0.8}px system-ui, sans-serif`;
      ctx.strokeText(s, PX[p], yy);
      ctx.fillStyle = q.der || q.izq ? COLOR.avionLimitado : COLOR.avionCerrado;
      ctx.fillText(s, PX[p], yy);
      ctx.font = `800 ${px}px system-ui, sans-serif`;
      puestosR.push(PX[p], yy, s.length * px * 0.5);
    }
  }
}

/** Qué posición hay bajo un punto de la pantalla. */
function posicionEn(sx: number, sy: number): number {
  const [wx, wy] = aMundo(sx, sy);
  let mejor = -1, mejorD = Infinity;
  for (let p = 0; p < RED.n; p++) {
    if (OCULTA[p]) continue;
    const dx = wx - PX[p], dy = wy - PY[p];
    const d = dx * dx + dy * dy;
    const r = Math.max(26 * UPM, 24 / CAM.k);   /* con el mapa lejos, el dedo sigue teniendo dónde tocar */
    if (d < r * r && d < mejorD) { mejorD = d; mejor = p; }
  }
  return mejor;
}
