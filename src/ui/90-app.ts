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
  iniciarFondo($('fondoCapa'));
  conectarGestos($('lienzo'), tocarMapa);
  window.addEventListener('resize', () => { ajustarTamano(); if (window.__fondoCam) window.__fondoCam(); });
  encuadrar(0, 0, MUNDO.w, MUNDO.h, 20, 0);
  if (window.__fondoCam) window.__fondoCam();
  marcarSucio();
  conectarInterfaz();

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
  if (!EST.seleccion.size) { hoja.hidden = true; return; }
  hoja.hidden = false;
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
      (limitadas ? limitadas + (limitadas === 1 ? ' queda limitada' : ' quedan limitadas') : '') +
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
    dice = 'restricción de movimiento';
    porque = efe.slice(5).trim();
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
  b.onclick = () => { irA(PX[otra], PY[otra], Math.max(CAM.k, 1), 420); };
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

const nomModelo = (m: string): string => NOMBRE_MODELO[m] || m;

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
    (NOMBRE_MODELO[m] || '').toUpperCase().replace(/[\s-]/g, '').includes(filtro.replace(/[\s-]/g, ''));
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
      b.innerHTML = `<b>${esc(nom ? nom : m)}</b><small>${nom ? esc(m) + ' · ' : ''}cat. ${CATS[c]} · ${FLOTA.enverg[m] || FLOTA.acft[m]?.b || '?'} m</small>`;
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
    $('btnVista').textContent = EST.vista === 'real' ? '🛰' : '▦';
    aplicarVista();
    $('fondo').style.display = EST.vista === 'real' ? '' : 'none';
    encuadrar(0, 0, MUNDO.w, MUNDO.h, 20, 300);
    if (window.__fondoCam) window.__fondoCam();
    marcarSucio();
  };

  for (const c of Array.from(document.querySelectorAll<HTMLInputElement>('[data-capa]'))) {
    c.onchange = () => {
      (EST.capas as Record<string, boolean>)[c.dataset.capa!] = c.checked;
      invalidarFija();
      if (c.dataset.capa === 'fondo') {
        encenderSatelite(c.checked);
        txt('satEstado', c.checked ? 'Se van bajando las imágenes de lo que vas mirando.' : '');
      }
      marcarSucio();
    };
  }
  avisoFallo = (m) => { txt('satEstado', m); };
  $('miBajarSat').onclick = async () => {
    if (bajando) return;
    const chk = document.querySelector<HTMLInputElement>('[data-capa=fondo]')!;
    if (!chk.checked) { chk.checked = true; EST.capas.fondo = true; encenderSatelite(true); marcarSucio(); }
    bajando = true;
    await precargarTeselas(
      (hechas, total) => txt('satEstado', 'Bajando ' + hechas + ' de ' + total + ' imágenes…'),
      () => false,
    );
    bajando = false;
    txt('satEstado', 'Foto satelital completa: moverse por el mapa ya no pide nada.');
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
    irA(PX[p], PY[p], Math.max(CAM.k, 1.2), 450);
    buscar.blur();
  };
  buscar.oninput = ir;
  buscar.onkeydown = (e) => { if ((e as KeyboardEvent).key === 'Enter') ir(); };
  conectarReglas();
  pintarAvion();
}
