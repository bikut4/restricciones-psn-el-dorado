/* Interfaz · el armado de la aplicación de restricciones. */

const $ = (id: string): HTMLElement => document.getElementById(id)!;
const oculto = (id: string): boolean => ($(id) as HTMLElement).hidden === true;
const txt = (id: string, s: string): void => { const e = document.getElementById(id); if (e) e.textContent = s; };
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

interface Paquete {
  reglas: DatosCrudos;
  geo: GeoDatos;
  esquema: Esquema;
  flota: FlotaDatos;
  piso: PisoDatos;
  /** Solo en el archivo suelto; la app los pide aparte, después de abrir. */
  aviones?: AvionesDatos;
}

/* ---------- pantalla de carga ---------- */
let bajando = false;
function paso(texto: string, pct: number, detalle = ''): void {
  txt('cargaPaso', texto);
  txt('cargaDetalle', detalle);
  const r = document.getElementById('cargaRelleno');
  if (r) r.style.width = Math.max(0, Math.min(100, pct)) + '%';
}
const respirar = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));

async function arrancar(p: Paquete): Promise<void> {
  const t0 = performance.now();
  paso('Preparando las posiciones y las reglas…', 6);
  await respirar();
  compilarRed(iniciarReglas(p.reglas));
  for (const id in p.reglas.positions) FISICO[id] = p.reglas.positions[id].physical || '';
  cargarGeometriaFlota(p.flota);

  paso('Dibujando las aeronaves…', 14);
  await respirar();
  for (const modelo in p.flota.acft) silueta(modelo);

  paso('Armando el mapa…', 22);
  await respirar();
  iniciarLienzo($('lienzo') as HTMLCanvasElement, p.geo, p.esquema);
  iniciarFondo($('fondoCapa'), p.piso);
  conectarGestos($('lienzo'), tocarMapa);
  window.addEventListener('resize', () => { ajustarTamano(); if (window.__fondoCam) window.__fondoCam(); });
  conectarInterfaz();
  vistaInicial();
  if (window.__fondoCam) window.__fondoCam();
  if (p.aviones) ponerAviones(p.aviones);
  marcarSucio();

  /* Nada más que pedir: el mapa de vectores ya viene dentro del archivo.  La foto
     satelital solo se baja si el usuario la enciende en el menú. */
  paso('Listo', 100);
  await respirar();
  const editadas = cambiosReglas();
  txt('estado', RED.n + ' posiciones · ' + RED.m + ' reglas' + (editadas.nuevas || editadas.borradas ? ' (editadas)' : '') + ' · listo en ' +
    ((performance.now() - t0) / 1000).toFixed(1) + ' s');
  const capa = $('carga');
  capa.classList.add('listo');
  setTimeout(() => { capa.hidden = true; }, 400);
}

/* ---------- selección ---------- */

let relojAviso = 0;

/** Mensaje corto y flotante; se va solo. */
function avisar(m: string): void {
  const e = $('aviso');
  e.textContent = m;
  e.hidden = false;
  requestAnimationFrame(() => e.classList.add('ver'));
  clearTimeout(relojAviso);
  relojAviso = window.setTimeout(() => {
    e.classList.remove('ver');
    setTimeout(() => { if (!e.classList.contains('ver')) e.hidden = true; }, 220);
  }, 4000);
}

/**
 * Si la posición que se va a sumar ya está restringida por las elegidas, devuelve el
 * motivo para avisarlo; si se puede usar igual, devuelve null.
 */
function motivoBloqueo(psn: number): string | null {
  const a = AFECTADAS.get(psn);
  if (!a) return null;
  const yo = RED.ids[psn];
  const otra = RED.ids[a.origen] + (E15IDX.includes(psn) && E15IDX.includes(a.origen) ? ' (es el mismo puesto E15)' : '');
  if (esCierre(a.efecto)) return 'La ' + yo + ' está restringida: no se puede usar mientras la ' + otra + ' esté en uso.';
  if (a.efecto === Efecto.Movimiento && SALIDAS.has(psn)) return SALIDAS.get(psn)!.der || SALIDAS.get(psn)!.izq ? null : 'La ' + yo + ' no se puede mover ni remolcar con lo que ya elegiste.';
  if (a.efecto === Efecto.Movimiento) return 'La ' + yo + ' está restringida: con la ' + otra + ' en uso no se puede sacar ni meter el avión.';
  if (a.efecto === Efecto.Limitada && a.maxCat < 4 && hayAvion() && EST.cat > a.maxCat)
    return 'La ' + yo + ' está restringida: con la ' + otra + ' en uso solo admite hasta tamaño ' + CATS[a.maxCat] +
      ', y ' + (EST.modelo ? 'el ' + nomModelo(EST.modelo) + ' es' : 'buscas') + ' tamaño ' + CATS[EST.cat] + '.';
  return null;
}

function tocarPosicion(psn: number): void {
  if (EST.seleccion.has(psn)) EST.seleccion.delete(psn);
  else {
    /* de a una, salvo que el usuario haya pedido varias en el menú */
    if (!EST.multiple) EST.seleccion.clear();
    else {
      /* sumando a lo ya elegido: no se deja elegir una que quedó restringida */
      const motivo = motivoBloqueo(psn);
      if (motivo) { avisar(motivo); return; }
    }
    EST.seleccion.add(psn);
  }
  tras();
  enfocar(false);
}
/* ---------- la E15 ----------
   Es un solo puesto con cinco variantes, y en el mapa se dibuja una sola.  Tocarla abre
   un selector con las cinco; las restricciones se muestran para la que se elija. */

/** Límites físicos de cada posición, tal como vienen en las reglas («Max Span: 70 m»). */
const FISICO: Record<string, string> = {};

/** «Max Span: 70 m, Max lenght: 30 m» → «envergadura hasta 70 m, largo hasta 30 m». */
function fisicoEnEspanol(t: string): string {
  if (!t || t === 'N/A') return '';
  return t.split(',').map((parte) => {
    const m = parte.trim().match(/^(max|min)\s*(span|leng?ht?|length)\s*:\s*(.+)$/i);
    if (!m) return parte.trim();
    const que = /span/i.test(m[2]) ? 'envergadura' : 'largo';
    const valor = m[3].replace(/(\d)\s*m$/i, '$1 m');
    return que + (m[1].toLowerCase() === 'max' ? ' hasta ' : ' de más de ') + valor;
  }).join(', ');
}

/** ¿Hay alguna regla entre estas dos posiciones, en cualquier sentido? */
function seEstorban(a: number, b: number): boolean {
  for (const q of quienAfectaA(a)) if (q.origen === b) return true;
  for (const q of quienAfectaA(b)) if (q.origen === a) return true;
  return false;
}

/** Las otras variantes de la E15 cuando la elegida es una de ellas. */
const hermanasE15 = (p: number): number[] => (E15IDX.includes(p) ? E15IDX.filter((q) => q !== p) : []);

function abrirE15(): void {
  abrir('menu', false);
  const lista = $('e15Lista');
  lista.replaceChildren();
  const c = hayAvion() ? (EST.modelo ? RED.catDeModelo.get(EST.modelo) ?? -1 : EST.cat) : -1;
  const nom = EST.modelo ? 'el ' + nomModelo(EST.modelo) : 'un avión tamaño ' + CATS[EST.cat];
  for (const p of E15IDX) {
    const id = RED.ids[p];
    const rango = RED.min[p] === RED.max[p] ? 'solo tamaño ' + CATS[RED.max[p]]
      : 'tamaño ' + CATS[RED.min[p]] + ' a ' + CATS[RED.max[p]];
    const fis = fisicoEnEspanol(FISICO[id]);
    let nota = '';
    if (EST.seleccion.has(p)) nota = 'elegida · toca para quitarla';
    else if (c >= 0) nota = cabe(p, c) ? '✓ ' + nom + ' cabe aquí' : '✕ ' + nom + ' no cabe aquí';
    const b = document.createElement('button');
    b.className = 'avionItem e15Item' + (EST.seleccion.has(p) ? ' on' : '') + (c >= 0 && !cabe(p, c) ? ' noCabe' : '');
    b.innerHTML = `<b>${esc(id)}</b><span>${esc(rango + (fis ? ' · ' + fis : ''))}</span>` +
      (nota ? `<small>${esc(nota)}</small>` : '');
    b.onclick = () => { abrir('e15', false); tocarPosicion(p); };
    lista.append(b);
  }
  /* las que no se estorban entre sí se pueden ocupar a la vez */
  const juntas: string[] = [];
  for (let i = 0; i < E15IDX.length; i++)
    for (let j = i + 1; j < E15IDX.length; j++)
      if (!seEstorban(E15IDX[i], E15IDX[j])) juntas.push(RED.ids[E15IDX[i]] + ' y ' + RED.ids[E15IDX[j]]);
  txt('e15Nota', 'Es un solo puesto: al ocupar una variante, las demás no se pueden usar' +
    (juntas.length ? ', salvo ' + juntas.join(', ') + ', que se pueden ocupar a la vez.' : '.'));
  abrir('e15', true);
}

/** Lo que pasa al tocar el mapa: la E15 pregunta primero cuál de sus variantes. */
function tocarMapa(psn: number): void {
  if (!oculto('e15')) abrir('e15', false);
  if (E15IDX.includes(psn)) { abrirE15(); return; }
  tocarPosicion(psn);
}

function tras(): void {
  recalcular();
  pintarHoja();
  marcarSucio();
}
function limpiarSeleccion(): void {
  EST.seleccion.clear();
  tras();
}

/* ---------- celular ----------
   Sectores para saltar de una parte a otra con un toque, la hoja que se sube y se baja con el dedo, y el mapa que se acomoda en
   el espacio que la hoja deja libre. */
const PREF = 'psn_estudio_';
function guardaPref(k: string, v: string): void { try { localStorage.setItem(PREF + k, v); } catch { /* sin permiso: no se recuerda */ } }
function leePref(k: string): string { try { return localStorage.getItem(PREF + k) || ''; } catch { return ''; } }

const SECTORES: { k: string; t: string; z: string[] }[] = [
  { k: 'todo', t: 'Todo', z: [] },
  { k: 'norte', t: '11 a 24', z: ['norte'] }, { k: 'espin1', t: '26 a 42', z: [] }, { k: 'espin2', t: '43 a 61', z: [] },
  { k: 'rem_norte', t: '62 a 68', z: ['rem_norte'] }, { k: 'sur', t: '71 a 89', z: ['sur'] }, { k: 'rem_sur', t: '101 a 107', z: ['rem_sur'] },
  { k: 't2', t: 'T2 · F', z: ['t2'] }, { k: 'carga', t: 'Carga · E', z: ['carga'] }, { k: 'manto', t: 'Mantenimiento · G', z: ['manto', 'recinto'] },
];
let sectorActual = 'todo';
const RANGO: Record<string, [number, number]> = { norte: [11, 24], espin1: [26, 42], espin2: [43, 61], rem_norte: [62, 68], sur: [71, 89], rem_sur: [101, 107] };
function delSector(k: string): number[] {
  const out: number[] = [];
  for (let p = 0; p < RED.n; p++) {
    const id = RED.ids[p], n = /^\d+$/.test(id) ? +id : 0, r = RANGO[k];
    if (k === 'todo' || (r && n >= r[0] && n <= r[1]) || (k === 't2' && id[0] === 'F') || (k === 'carga' && id[0] === 'E') || (k === 'manto' && id[0] === 'G')) out.push(p);
  }
  return out;
}

const enTelefono = (): boolean => CAM.vw < 700 || CAM.vh <= 500;
/** Lo que queda libre del mapa entre la barra de arriba y la hoja. */
function libre(): { x0: number; y0: number; x1: number; y1: number } {
  const l = { x0: 0, y0: 0, x1: CAM.vw, y1: CAM.vh };
  const s = $('sectores').getBoundingClientRect(), b = document.querySelector('.barra')!.getBoundingClientRect();
  const col = s.height > s.width;   /* en computador los sectores van en columna, a la izquierda */
  l.y0 = Math.max(b.bottom, s.height && !col ? s.bottom : 0) + 4;
  if (col) l.x0 = s.right;
  const h = $('hoja');
  if (!h.hidden) {
    const r = h.getBoundingClientRect();
    if (r.width < CAM.vw * 0.75) l.x0 = r.right;
    else if (r.width >= CAM.vw * 0.75) l.y1 = Math.max(l.y0 + 120, CAM.vh - r.height);
  }
  return l;
}
function encuadrarPsn(ps: number[], margen: number, kTope: number, ms: number): void {
  if (!ps.length) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of ps) { x0 = Math.min(x0, PX[p]); x1 = Math.max(x1, PX[p]); y0 = Math.min(y0, PY[p]); y1 = Math.max(y1, PY[p]); }
  if (EST.vista === 'real' && hayG() && ps.some((p) => EST.seleccion.has(p))) { x0 = Math.min(x0, 1190); x1 = Math.max(x1, 2000); y1 = Math.max(y1, 1090); }   /* que se vean las dos salidas */
  const m = margen * UPM, l = libre();
  const k = limitarK(Math.min(kTope, (l.x1 - l.x0 - 12) / (x1 - x0 + 2 * m), (l.y1 - l.y0 - 12) / (y1 - y0 + 2 * m)));
  irA((x0 + x1) / 2 + (CAM.vw / 2 - (l.x0 + l.x1) / 2) / k, (y0 + y1) / 2 + (CAM.vh / 2 - (l.y0 + l.y1) / 2) / k, k, ms);
}
function irSector(k: string, ms = 380): void {
  marcarSector(k, ms);
  encuadrarPsn(delSector(k), k === 'todo' ? 45 : 42, 3, ms);
}
function marcarSector(k: string, ms: number): void {
  sectorActual = k;
  guardaPref('sector', k);
  document.querySelectorAll<HTMLElement>('#sectores [data-s]').forEach((b) => {
    const on = b.dataset.s === k;
    b.classList.toggle('on', on);
    if (on) { const c = $('sectores'); c.scrollTo({ left: b.offsetLeft - c.clientWidth / 2 + b.offsetWidth / 2, behavior: ms ? 'smooth' : 'auto' }); }
  });
}
/** Que se vean la elegida y las que cierra.  Si ya se ven bien y no es un teléfono, el mapa no se mueve. */
function enfocar(siempre: boolean, ms = 420): void {
  if (!EST.seleccion.size || (!siempre && !enTelefono())) return;
  if (EST.seleccion.size === 1) { const p = [...EST.seleccion][0], s = SECTORES.find((x) => x.k !== 'todo' && delSector(x.k).includes(p)); if (s) marcarSector(s.k, ms); }
  requestAnimationFrame(() => encuadrarPsn([...EST.seleccion, ...AFECTADAS.keys()], 48, Math.max(EST.vista === 'real' ? 0.75 : 1.15, Math.min(CAM.k, 2)), ms));
}
function vistaInicial(): void {
  const s = leePref('sector');
  irSector(SECTORES.some((x) => x.k === s) ? s : enTelefono() && CAM.vh > CAM.vw ? 'norte' : 'todo', 0);
}
function vistaEnBoton(): void {
  const real = EST.vista === 'real';
  $('btnVista').textContent = real ? '🛰' : '▦';
  $('chVista').textContent = real ? '▦ Esquema' : '🛰 Real';
}

let irDeBusqueda: (id: string) => void = () => {};
function sugerir(q: string): void {
  const c = $('sugeridas'), t = q.trim().toUpperCase();
  c.replaceChildren();
  const L = t ? RED.ids.filter((id) => id.startsWith(t) && !/^E15[A-D]/.test(id)).sort((a, b) => RED.rank[RED.indice.get(a)!] - RED.rank[RED.indice.get(b)!]).slice(0, 14) : [];
  c.hidden = !t;
  if (t && !L.length) c.textContent = 'No hay una posición que empiece por ' + t;
  for (const id of L) {
    const b = document.createElement('button');
    b.textContent = id;
    b.onpointerdown = (e) => { e.preventDefault(); };
    b.onclick = () => irDeBusqueda(id);
    c.append(b);
  }
}

/** Alto de la hoja: baja (solo el resumen), media o alta. */
let hojaAlto: 'baja' | 'media' | 'alta' = 'media';
function hojaEn(a: 'baja' | 'media' | 'alta'): void {
  hojaAlto = a;
  const h = $('hoja');
  h.classList.toggle('baja', a === 'baja');
  h.classList.toggle('alta', a === 'alta');
  document.body.classList.toggle('hojaAlta', a === 'alta');
  if (a === 'baja') h.scrollTop = 0;
}
/** Los tamaños que admite la elegida, para cambiar el avión sin salir de la hoja. */
function pintarTamanos(): void {
  const c = $('hojaTam');
  c.replaceChildren();
  if (EST.seleccion.size !== 1) { c.hidden = true; return; }
  c.hidden = false;
  const p = [...EST.seleccion][0], act = EST.modelo ? -1 : EST.cat;
  for (let k = RED.min[p]; k <= RED.max[p]; k++) {
    const b = document.createElement('button');
    b.textContent = CATS[k];
    b.setAttribute('aria-label', 'Con un avión tamaño ' + CATS[k]);
    b.classList.toggle('on', act === k);
    b.onclick = () => { elegirAvion(null, act === k ? -1 : k); enfocar(false); };
    c.append(b);
  }
  const m = document.createElement('button');
  m.className = 'ancho' + (EST.modelo ? ' on' : '');
  m.textContent = EST.modelo ? '✈ ' + nomModelo(EST.modelo) : '✈ Elegir modelo';
  m.onclick = () => { abrir('avion', true); pintarAvion(); };
  c.append(m);
}
function conectarCelular(): void {
  const c = $('sectores');
  $('chVista').onclick = () => $('btnVista').click();
  for (const s of SECTORES) {
    const b = document.createElement('button');
    b.dataset.s = s.k;
    b.textContent = s.t;
    b.onclick = () => irSector(s.k);
    c.append(b);
  }
  vistaEnBoton();
  if (leePref('foto')) { EST.capas.fondo = true; document.querySelector<HTMLInputElement>('[data-capa=fondo]')!.checked = true; encenderFoto(true); }
  /* la hoja sigue al dedo desde su cabecera */
  const h = $('hoja'), cab = $('hojaAgarre');
  let y0 = -1, alto0 = 0, alto = 0, t0 = 0;
  const orden = ['baja', 'media', 'alta'] as const;
  const mover = (d: number): void => { hojaEn(orden[Math.max(0, Math.min(2, orden.indexOf(hojaAlto) + d))]); if (hojaAlto !== 'alta') enfocar(false); };
  cab.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    y0 = e.clientY; alto0 = alto = h.offsetHeight; t0 = performance.now(); cab.setPointerCapture(e.pointerId); h.classList.add('arrastra');
  });
  cab.addEventListener('pointermove', (e) => {
    if (y0 < 0 || !enTelefono() || CAM.vw > CAM.vh) return;
    alto = Math.max(70, Math.min(CAM.vh * 0.88, alto0 + y0 - e.clientY));
    h.style.height = alto + 'px'; h.style.maxHeight = 'none';
  });
  const fin = (e: PointerEvent): void => {
    if (y0 < 0) return;
    const d = y0 - e.clientY, rapido = performance.now() - t0 < 260;
    y0 = -1; h.classList.remove('arrastra'); h.style.height = ''; h.style.maxHeight = '';
    if (Math.abs(d) < 6) { mover(hojaAlto === 'alta' ? -1 : 1); return; }
    if (d < -70 && hojaAlto === 'baja') { limpiarSeleccion(); return; }
    const n = Math.abs(d) > CAM.vh * 0.38 ? 2 : Math.abs(d) > (rapido ? 24 : 50) ? 1 : 0;
    mover(d > 0 ? n : -n);
  };
  cab.addEventListener('pointerup', fin);
  cab.addEventListener('pointercancel', fin);
}

const TIPO_PUESTO = ['Puesto con puente', 'Puesto remoto', 'Puesto de carga', 'Puesto de mantenimiento', 'Recinto'];

/** «con cualquier avión», «con un avión tamaño D», «con un avión del grupo C5 o C6». */
function fraseCondicion(k: number): string {
  if (RED.rAny[k]) return 'con cualquier avión';
  const letras: string[] = [];
  for (let c = 0; c < 5; c++) if (RED.rCatCond[k] & (1 << c)) letras.push(CATS[c]);
  const grupos: string[] = [];
  for (let i = 0; i < GRUPOS.length; i++) if (RED.rGrpCond[k] & (1 << i)) grupos.push(GRUPOS[i]);
  const partes: string[] = [];
  if (letras.length) partes.push('un avión tamaño ' + letras.join(' o '));
  if (grupos.length) partes.push('un avión del grupo ' + grupos.join(' o '));
  return partes.length ? 'con ' + partes.join(', o ') : 'con cualquier avión';
}

/** Qué le pasa a la posición afectada, dicho de frente. */
function fraseEfecto(efecto: Efecto, maxCat: number, k: number): string {
  switch (efecto) {
    case Efecto.Cerrada: return 'no se puede usar';
    case Efecto.CerradaCondicional: return 'puede quedar sin uso, depende del modelo exacto';
    case Efecto.SinModelos: return 'no admite ciertos modelos';
    case Efecto.Movimiento: return 'no se puede sacar o meter el avión';
    default:
      return maxCat < 4 ? 'solo admite hasta tamaño ' + CATS[maxCat]
        : 'queda con una condición: ' + RED.rEfeTxt[k];
  }
}

const esCierre = (e: Efecto): boolean => e === Efecto.Cerrada || e === Efecto.CerradaCondicional;

/** Las afectadas, primero las que no se pueden usar y luego en el orden de la plataforma. */
const filasOrdenadas = (): [number, Afectacion][] => [...AFECTADAS.entries()].sort((a, b) =>
  (esCierre(a[1].efecto) ? 0 : 1) - (esCierre(b[1].efecto) ? 0 : 1) || RED.rank[a[0]] - RED.rank[b[0]]);

function pintarHoja(): void {
  const hoja = $('hoja');
  document.body.classList.toggle('conHoja', EST.seleccion.size > 0);
  if (!EST.seleccion.size) { hoja.hidden = true; hojaEn('media'); return; }
  if (hoja.hidden) hoja.scrollTop = 0;
  hoja.hidden = false;
  pintarTamanos();
  const elegidas = [...EST.seleccion].sort((a, b) => RED.rank[a] - RED.rank[b]);
  txt('hojaTitulo', (elegidas.length === 1 ? 'Posición ' : 'Posiciones ') + elegidas.map((p) => RED.ids[p]).join(', '));

  /* ficha de la posición, cuando es una sola */
  const ficha = $('hojaFicha');
  if (elegidas.length === 1) {
    const p = elegidas[0];
    const rango = RED.min[p] === RED.max[p] ? 'solo aviones tamaño ' + CATS[RED.max[p]]
      : 'aviones de tamaño ' + CATS[RED.min[p]] + ' a ' + CATS[RED.max[p]];
    const partes = [TIPO_PUESTO[RED.tipo[p]], 'admite ' + rango];
    if (RED.puerta[p] && RED.tipo[p] === 0) partes.push('puerta ' + RED.puerta[p]);
    if (hayAvion()) {
      const nom = EST.modelo ? 'el ' + nomModelo(EST.modelo) : 'un avión tamaño ' + CATS[EST.cat];
      partes.push(CABEN.has(p) ? '✓ ' + nom + ' cabe aquí' : '✕ ' + nom + ' no cabe aquí');
    }
    ficha.textContent = partes.join(' · ');
    ficha.hidden = false;
  } else { ficha.hidden = true; }

  /* las otras variantes de la E15 elegida van en la lista como cualquier otra posición;
     aquí se dicen todas juntas para que se vea de un vistazo qué queda del puesto */
  const hermanas = new Set<number>();
  for (const p of elegidas) for (const q of hermanasE15(p)) if (!EST.seleccion.has(q)) hermanas.add(q);
  let cerradas = 0, limitadas = 0;
  for (const [, a] of AFECTADAS) esCierre(a.efecto) ? cerradas++ : limitadas++;
  const e15Txt = (): string => {
    const sinUso = [...hermanas].filter((q) => AFECTADAS.has(q)).map((q) => RED.ids[q]);
    const libres = [...hermanas].filter((q) => !AFECTADAS.has(q)).map((q) => RED.ids[q]);
    const y = (l: string[]): string => l.length > 1 ? l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1] : l[0];
    const partes: string[] = [];
    if (sinUso.length) partes.push('De la E15 no se pueden usar ' + y(sinUso) + ' (es el mismo puesto)');
    if (libres.length) partes.push((libres.length === 1 ? 'la ' + libres[0] + ' sí se puede ocupar' : y(libres) + ' sí se pueden ocupar') + ' a la vez');
    return partes.join('; ') + '.';
  };
  const cual = elegidas.length === 1 ? 'la ' + RED.ids[elegidas[0]] : 'estas ' + elegidas.length;
  const conAvion = hayAvion() ? ' con ' + (EST.modelo ? 'el ' + nomModelo(EST.modelo) : 'un avión tamaño ' + CATS[EST.cat]) : '';
  txt('hojaResumen', cerradas || limitadas
    ? 'Si ocupas ' + cual + conAvion + ': ' +
      (cerradas ? cerradas + (cerradas === 1 ? ' posición no se puede usar' : ' posiciones no se pueden usar') : '') +
      (cerradas && limitadas ? ' y ' : '') +
      (limitadas ? limitadas + (SALIDAS.size && SALIDAS.size === limitadas ? (limitadas === 1 ? ' solo puede moverse por un lado' : ' tienen restringido el movimiento') : limitadas === 1 ? ' queda limitada' : ' quedan limitadas') : '') +
      '.' + (hermanas.size ? ' ' + e15Txt() : '')
    : 'Ocupar ' + cual + conAvion + ' no afecta a ninguna otra posición.' + (hermanas.size ? ' ' + e15Txt() : ''));

  const lista = $('hojaLista');
  lista.replaceChildren();
  for (const [psn, a] of filasOrdenadas()) lista.append(fila(a.origen, psn, a.efecto, a.maxCat, a.regla, false));

  /* la pregunta al revés */
  const inv = $('hojaInverso');
  inv.replaceChildren();
  if (elegidas.length === 1) {
    const yo = RED.ids[elegidas[0]];
    const quien = quienAfectaA(elegidas[0]);
    txt('hojaInversoTitulo', quien.length
      ? 'Y al revés: la ' + yo + ' se ve afectada si ocupan ' + quien.length +
        (quien.length === 1 ? ' posición' : ' posiciones')
      : 'Al revés: ninguna otra posición afecta a la ' + yo);
    for (const q of quien) inv.append(fila(q.origen, elegidas[0], q.efecto, q.maxCat, q.regla, true));
  } else txt('hojaInversoTitulo', '');
  txt('hojaReglas', elegidas.length === 1 ? '📋 Ver y editar las restricciones de la ' + RED.ids[elegidas[0]] : '📋 Ver y editar las restricciones');
}

/**
 * Una fila de la lista.  `desde` es la posición que causa la restricción y `hacia` la
 * que la sufre; la frase se arma mirando desde donde está parado el usuario.
 */
function fila(desde: number, hacia: number, efecto: Efecto, maxCat: number, regla: number, inverso: boolean): HTMLElement {
  const b = document.createElement('button');
  b.className = 'fila ' + (esCierre(efecto) ? 'cerrada' : 'limitada');
  const otra = inverso ? desde : hacia;          /* la que se muestra en negrilla */
  const efe = RED.rEfeTxt[regla];
  let dice: string, porque: string;
  if (efe.toUpperCase().startsWith('MOVE:')) {
    const q = (inverso ? null : SALIDAS.get(hacia)) || salidaDe(regla)!;
    dice = inverso ? 'le tapa la salida ' + (q.der ? 'de abajo, por la G4' : 'de la derecha, por la G6') : fraseSalida(q);
    porque = inverso ? 'mientras esté ocupada, la ' + RED.ids[hacia] + ' ' + fraseSalida(q)
      : q.por ? q.por : 'mientras la ' + RED.ids[desde] + ' esté ocupada';
    if (!q.der && !q.izq) b.className = 'fila cerrada';
  } else if (inverso) {
    /* parado en la posición afectada: qué le hace la otra */
    dice = esCierre(efecto) ? 'deja sin uso la ' + RED.ids[hacia]
      : efecto === Efecto.Limitada && maxCat < 4 ? 'limita la ' + RED.ids[hacia] + ' a tamaño ' + CATS[maxCat]
        : 'afecta la ' + RED.ids[hacia];
    porque = 'cuando la ' + RED.ids[desde] + ' se ocupa ' + fraseCondicion(regla);
  } else {
    /* parado en la que se va a ocupar: qué le hace a la otra */
    dice = fraseEfecto(efecto, maxCat, regla);
    porque = 'mientras la ' + RED.ids[desde] + ' esté ocupada ' + fraseCondicion(regla);
  }
  if (E15IDX.includes(desde) && E15IDX.includes(hacia)) porque = 'es el mismo puesto E15: ' + porque;
  b.innerHTML = `<b>${esc(RED.ids[otra])}</b><span>${esc(dice)}</span><small>${esc(porque)}</small>`;
  b.onclick = () => { hojaEn('media'); const l = libre(), k = Math.max(CAM.k, EST.vista === 'real' ? 0.6 : 0.9);
    irA(PX[otra] + (CAM.vw / 2 - (l.x0 + l.x1) / 2) / k, PY[otra] + (CAM.vh / 2 - (l.y0 + l.y1) / 2) / k, k, 420); };
  return b;
}

/* ---------- avión elegido ---------- */

/* Los que más se ven en El Dorado, en ese orden: la familia A320 y los 737 de pasajeros,
   los 787, el ATR, y los de largo alcance y carga que operan a diario. */
const COMUNES = ['320', '32N', '319', '321', '32Q', '73H', '7M8', '7M9', '788', '789', 'AT7',
  '76Y', '33X', '332', '333', '359', '77W', '77F', '74Y', '74N', 'E90'];

/** Nombre corriente del modelo, para que se reconozca sin saberse el código. */
const NOMBRE_MODELO: Record<string, string> = {
  '320': 'A320', '32N': 'A320neo', '319': 'A319', '321': 'A321', '32Q': 'A321neo',
  '73H': '737-800', '7M8': '737 MAX 8', '7M9': '737 MAX 9', '788': '787-8', '789': '787-9',
  'AT7': 'ATR 72', '76Y': '767-300F', '33X': 'A330-200F', '332': 'A330-200', '333': 'A330-300',
  '359': 'A350-900', '77W': '777-300ER', '77F': '777F', '74Y': '747-400F', '74N': '747-8F', 'E90': 'E190',
};

const nomModelo = (m: string): string => NOMBRE_MODELO[m] || FLOTA.nombres?.[m] || m;

/** Primero los comunes; después todos los demás, por categoría y código. */
function listaModelos(): { comunes: string[]; resto: string[] } {
  const hay = new Set(RED.catDeModelo.keys());
  const comunes = COMUNES.filter((m) => hay.has(m));
  const resto = [...hay].filter((m) => !comunes.includes(m)).sort((a, b) =>
    (RED.catDeModelo.get(a)! - RED.catDeModelo.get(b)!) || a.localeCompare(b));
  return { comunes, resto };
}

function pintarAvion(): void {
  const cont = $('avionLista');
  cont.replaceChildren();
  const filtro = ($('avionBuscar') as HTMLInputElement).value.trim().toUpperCase();
  const pasa = (m: string): boolean => !filtro || m.includes(filtro) ||
    nomModelo(m).toUpperCase().replace(/[\s-]/g, '').includes(filtro.replace(/[\s-]/g, ''));
  const { comunes, resto } = listaModelos();
  const grupo = (titulo: string, lista: string[]): void => {
    const vis = lista.filter(pasa);
    if (!vis.length) return;
    const t = document.createElement('div');
    t.className = 'menuTitulo avionGrupo';
    t.textContent = titulo;
    cont.append(t);
    for (const m of vis) {
      const b = document.createElement('button');
      b.className = 'avionItem' + (EST.modelo === m ? ' on' : '');
      const c = RED.catDeModelo.get(m)!;
      const nom = NOMBRE_MODELO[m];
      b.innerHTML = `<b>${esc(nom ? nom : m)}</b><small>${nom ? esc(m) + ' · ' : ''}cat. ${CATS[c]} · ${String(FLOTA.enverg[m] || FLOTA.acft[m]?.b || '?').replace('.', ',')}&nbsp;m</small>`;
      b.onclick = () => { elegirAvion(m, -1); };
      cont.append(b);
    }
  };
  grupo('Los más comunes en El Dorado', comunes);
  grupo(comunes.some(pasa) ? 'Todos los demás' : 'Por tipo', resto);
  for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('#catChips button')))
    b.classList.toggle('on', !EST.modelo && EST.cat === CATS.indexOf(b.dataset.cat as Cat));
  const n = CABEN.size;
  txt('avionResumen', hayAvion()
    ? (EST.modelo ? 'El ' + nomModelo(EST.modelo) : 'Categoría ' + CATS[EST.cat]) + ' cabe en ' + n + ' de ' + RED.n + ' posiciones'
    : 'Elige un avión para ver dónde cabe');
  $('btnAvion').classList.toggle('on', hayAvion());
}

function elegirAvion(modelo: string | null, cat: number): void {
  EST.modelo = modelo;
  EST.cat = cat;
  recalcular();
  pintarAvion();
  pintarHoja();
  marcarSucio();
}

/* ---------- interfaz ---------- */

function abrir(id: string, si: boolean): void {
  $(id).hidden = !si;
  if (si && id === 'avion') $('reglas').hidden = true;
  if (si && id === 'reglas') $('avion').hidden = true;
  const b = { menu: 'btnMenu', avion: 'btnAvion' }[id];
  if (b) $(b).classList.toggle('on', si && id !== 'avion' ? true : si && hayAvion() ? true : si);
  document.body.classList.toggle('conPanel', !oculto('avion') || !oculto('reglas'));
  document.body.classList.toggle('conMenu', !oculto('menu') || !oculto('e15'));
}

function conectarInterfaz(): void {
  $('btnMenu').onclick = () => { abrir('menu', oculto('menu')); abrir('avion', false); };
  $('menu').onclick = (e) => { if (e.target === $('menu')) abrir('menu', false); };
  $('btnAvion').onclick = () => { abrir('avion', oculto('avion')); abrir('menu', false); pintarAvion(); };
  $('cerrarAvion').onclick = () => abrir('avion', false);
  $('miAvion').onclick = () => { abrir('menu', false); abrir('avion', true); pintarAvion(); };
  $('miLimpiar').onclick = () => { abrir('menu', false); limpiarSeleccion(); };
  $('hojaCerrar').onclick = limpiarSeleccion;
  $('e15Cerrar').onclick = () => abrir('e15', false);
  $('e15').onclick = (e) => { if (e.target === $('e15')) abrir('e15', false); };

  $('btnVista').onclick = () => {
    EST.vista = EST.vista === 'real' ? 'esquema' : 'real';
    vistaEnBoton();
    aplicarVista();
    encenderFoto(encendida);
    $('fondo').style.display = EST.vista === 'real' ? '' : 'none';
    if (EST.seleccion.size) enfocar(true, 0); else irSector(sectorActual, 0);
    if (window.__fondoCam) window.__fondoCam();
    marcarSucio();
  };

  for (const c of Array.from(document.querySelectorAll<HTMLInputElement>('[data-capa]'))) {
    c.onchange = () => {
      (EST.capas as Record<string, boolean>)[c.dataset.capa!] = c.checked;
      invalidarFija();
      if (c.dataset.capa === 'fondo') {
        encenderFoto(c.checked);
        guardaPref('foto', c.checked ? '1' : '');
        txt('satEstado', c.checked ? 'Se va bajando la foto de lo que vas mirando.' + (EST.vista === 'real' ? '' : ' Se ve en el mapa real.') : '');
      }
      marcarSucio();
    };
  }
  avisoFallo = (m) => { txt('satEstado', m); };
  $('miBajarSat').onclick = async () => {
    if (bajando) return;
    const chk = document.querySelector<HTMLInputElement>('[data-capa=fondo]')!;
    if (!chk.checked) { chk.checked = true; EST.capas.fondo = true; encenderFoto(true); guardaPref('foto', '1'); marcarSucio(); }
    bajando = true;
    const bien = await precargarFoto((hechas, total) => txt('satEstado', 'Bajando ' + hechas + ' de ' + total + ' imágenes…'));
    bajando = false;
    txt('satEstado', bien ? 'Foto lista para todo el aeropuerto.' : 'Algunas imágenes no llegaron; se piden otra vez cuando las mires.');
  };
  for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('#segTamano button')))
    b.onclick = () => {
      EST.tamano = b.dataset.tam as 'cat' | 'real';
      document.querySelectorAll('#segTamano button').forEach((x) => x.classList.toggle('on', x === b));
      marcarSucio();
    };
  const atenuar = $('chkAtenuar') as HTMLInputElement;
  atenuar.onchange = () => { EST.atenuarNoCaben = atenuar.checked; marcarSucio(); };
  const multiple = $('chkMultiple') as HTMLInputElement;
  multiple.checked = EST.multiple;
  multiple.onchange = () => {
    EST.multiple = multiple.checked;
    /* al volver a una sola, se deja la última elegida */
    if (!EST.multiple && EST.seleccion.size > 1) {
      const ultima = [...EST.seleccion].pop()!;
      EST.seleccion.clear();
      EST.seleccion.add(ultima);
      tras();
    }
  };

  for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('#catChips button')))
    b.onclick = () => {
      const c = CATS.indexOf(b.dataset.cat as Cat);
      elegirAvion(null, !EST.modelo && EST.cat === c ? -1 : c);
    };
  $('avionNinguno').onclick = () => elegirAvion(null, -1);
  ($('avionBuscar') as HTMLInputElement).oninput = pintarAvion;

  const buscar = $('buscar') as HTMLInputElement;
  const ir = (): void => {
    const q = buscar.value.trim().toUpperCase();
    if (q === 'E15' && E15IDX.length > 1) {
      irA(PX[E15IDX[0]], PY[E15IDX[0]], Math.max(CAM.k, 1.2), 450);
      abrirE15();
      return;
    }
    const p = RED.indice.get(q);
    if (p === undefined) return;
    EST.seleccion.clear();
    EST.seleccion.add(p);
    tras();
    enfocar(true);
    sugerir('');
    buscar.blur();
  };
  buscar.oninput = () => sugerir(buscar.value);
  buscar.onfocus = () => { buscar.select(); };
  buscar.onblur = () => { setTimeout(() => sugerir(''), 200); };
  buscar.onkeydown = (e) => { if ((e as KeyboardEvent).key === 'Enter') ir(); };
  irDeBusqueda = (id) => { buscar.value = id; ir(); };
  conectarReglas();
  conectarCelular();
  pintarAvion();
}
