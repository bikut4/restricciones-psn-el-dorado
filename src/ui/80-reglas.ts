/* Interfaz · las restricciones: verlas todas explicadas, y editarlas.

   Las reglas vienen en el archivo; las que el usuario cambia se guardan en este equipo
   (almacenamiento local del navegador) y se pueden exportar a un reglas.json para
   ponerlo en datos/ y que queden para todos.  Cada cambio vuelve a compilar la red:
   son 150 reglas, se compila en menos de un milisegundo. */

const CLAVE_REGLAS = 'restricciones-psn.reglas.v1';

/** Los datos crudos con los que arrancó la aplicación: posiciones, modelos y reglas originales. */
let DATOS_BASE: DatosCrudos;
/** Las reglas con las que se trabaja ahora (las originales, o las editadas). */
let REGLAS: ReglaCruda[] = [];

const claveRegla = (r: ReglaCruda): string => [r.source, r.target, r.condition.trim(), r.effect.trim()].join('|');
const copiaReglas = (l: ReglaCruda[]): ReglaCruda[] => l.map((r) => ({ source: r.source, target: r.target, condition: r.condition, effect: r.effect }));

/** Lee las reglas guardadas en el equipo, si las hay, y devuelve los datos para compilar. */
function iniciarReglas(d: DatosCrudos): DatosCrudos {
  DATOS_BASE = d;
  REGLAS = copiaReglas(d.rules);
  try {
    const g = localStorage.getItem(CLAVE_REGLAS);
    if (g) {
      const l = JSON.parse(g) as ReglaCruda[];
      if (Array.isArray(l) && l.every(esReglaValida)) REGLAS = copiaReglas(l);
    }
  } catch { /* sin almacenamiento (archivo abierto en modo privado): se usan las del archivo */ }
  return datosActuales();
}
const datosActuales = (): DatosCrudos => ({ positions: DATOS_BASE.positions, models: DATOS_BASE.models, rules: REGLAS });

function esReglaValida(r: unknown): r is ReglaCruda {
  const x = r as ReglaCruda;
  return !!x && typeof x.source === 'string' && typeof x.target === 'string' &&
    typeof x.condition === 'string' && typeof x.effect === 'string';
}

/** Cuántas reglas difieren de las del archivo: nuevas o cambiadas, y borradas. */
function cambiosReglas(): { nuevas: number; borradas: number; claves: Set<string> } {
  const base = new Map<string, number>();
  for (const r of DATOS_BASE.rules) base.set(claveRegla(r), (base.get(claveRegla(r)) || 0) + 1);
  const claves = new Set<string>();
  let nuevas = 0;
  for (const r of REGLAS) {
    const k = claveRegla(r);
    const c = base.get(k) || 0;
    if (c > 0) base.set(k, c - 1); else { nuevas++; claves.add(k); }
  }
  let borradas = 0;
  for (const c of base.values()) borradas += c;
  return { nuevas, borradas, claves };
}

/** Guarda en el equipo y vuelve a compilar todo lo que depende de las reglas. */
function aplicarReglas(): void {
  const { nuevas, borradas } = cambiosReglas();
  try {
    if (!nuevas && !borradas) localStorage.removeItem(CLAVE_REGLAS);
    else localStorage.setItem(CLAVE_REGLAS, JSON.stringify(REGLAS));
  } catch { /* sin almacenamiento: los cambios valen hasta cerrar la página */ }
  compilarRed(datosActuales());
  afectadasFirma = '';
  recalcular();
  pintarHoja();
  marcarSucio();
  txt('estado', RED.n + ' posiciones · ' + RED.m + ' reglas' + (nuevas || borradas ? ' (editadas)' : ''));
}

/* ---------- describir una regla en español corriente ---------- */

const yLista = (l: string[], conj = 'o'): string =>
  l.length > 1 ? l.slice(0, -1).join(', ') + ' ' + conj + ' ' + l[l.length - 1] : l[0] || '';

function describirCondicion(cond: string): string {
  const u = cond.toUpperCase().replace(/\s+/g, '');
  if (!u || u === 'ANY') return 'con cualquier avión';
  if (u.startsWith('MAX') || u.startsWith('NO')) return '(condición «' + cond + '», que la aplicación no tiene en cuenta)';
  const remoto = u.includes('REMOTO');
  const letras: string[] = [], grupos: string[] = [];
  for (const t of u.replace(/REMOTO/g, '').split(',')) {
    if (!t) continue;
    if (/^[BCDEF]$/.test(t)) letras.push(t); else grupos.push(t);
  }
  const partes: string[] = [];
  if (letras.length) partes.push('un avión tamaño ' + yLista(letras));
  if (grupos.length) partes.push('un avión del grupo ' + yLista(grupos));
  return 'con ' + (partes.join(', o ') || 'cualquier avión') + (remoto ? ' (en remoto)' : '');
}

function describirEfecto(efe: string): string {
  const e = efe.trim(), E = e.toUpperCase();
  if (E === 'X') return 'no se puede usar';
  if (E.startsWith('MOVE:')) return 'tiene una restricción de movimiento: ' + e.slice(5).trim();
  const mx = E.match(/^MAX\s*([B-F])/);
  if (mx) return 'solo admite hasta tamaño ' + mx[1];
  const no = e.match(/^no\s*(.+)$/i);
  if (no) {
    const l = no[1].replace(/\s+/g, '').split(',').filter(Boolean)
      .map((t) => (GRUPOS.includes(t.toUpperCase()) ? 'el grupo ' + t.toUpperCase() : 'el ' + nomModelo(t.toUpperCase())));
    return 'no admite ' + yLista(l);
  }
  return 'queda con una condición: ' + e;
}

/** «Mientras la 38 esté ocupada con cualquier avión, la 37 no se puede usar.» */
const describirRegla = (r: ReglaCruda): string =>
  'Mientras la ' + r.source + ' esté ocupada ' + describirCondicion(r.condition) + ', la ' + r.target + ' ' + describirEfecto(r.effect) + '.';

const esCierreTxt = (efe: string): boolean => efe.trim().toUpperCase() === 'X';

/* ---------- el panel ---------- */

let editando = -2;          /* −2 lista; −1 regla nueva; ≥0 índice en REGLAS */

function abrirReglas(filtro = ''): void {
  abrir('menu', false);
  abrir('avion', false);
  editando = -2;
  ($('reglasBuscar') as HTMLInputElement).value = filtro;
  pintarReglas();
  abrir('reglas', true);
}

function pintarReglas(): void {
  const enLista = editando === -2;
  $('reglasLista').hidden = !enLista;
  $('reglasHerramientas').hidden = !enLista;
  $('reglasEditor').hidden = enLista;
  if (!enLista) return;

  const { nuevas, borradas, claves } = cambiosReglas();
  txt('reglasCambios', nuevas || borradas
    ? 'Editadas en este equipo: ' + nuevas + (nuevas === 1 ? ' nueva o cambiada' : ' nuevas o cambiadas') +
      ', ' + borradas + (borradas === 1 ? ' borrada.' : ' borradas.')
    : 'Son las reglas del archivo, sin cambios.');
  $('reglasRestaurar').hidden = !(nuevas || borradas);

  const filtro = ($('reglasBuscar') as HTMLInputElement).value.trim().toUpperCase();
  const cont = $('reglasLista');
  cont.replaceChildren();
  const orden = REGLAS.map((r, i) => i).sort((a, b) => {
    const ra = REGLAS[a], rb = REGLAS[b];
    return ra.source.localeCompare(rb.source, undefined, { numeric: true }) ||
      ra.target.localeCompare(rb.target, undefined, { numeric: true });
  });
  let vistas = 0, grupo = '';
  for (const i of orden) {
    const r = REGLAS[i];
    if (filtro && r.source.toUpperCase() !== filtro && r.target.toUpperCase() !== filtro &&
      !describirRegla(r).toUpperCase().includes(filtro)) continue;
    if (r.source !== grupo) {
      grupo = r.source;
      const t = document.createElement('div');
      t.className = 'menuTitulo reglaGrupo';
      t.textContent = 'Al ocupar la ' + r.source;
      cont.append(t);
    }
    vistas++;
    const b = document.createElement('button');
    b.className = 'fila reglaFila ' + (esCierreTxt(r.effect) ? 'cerrada' : 'limitada') + (claves.has(claveRegla(r)) ? ' editada' : '');
    b.innerHTML = `<b>${esc(r.source)} → ${esc(r.target)}</b><span>${esc(describirRegla(r))}</span>` +
      `<small>${esc(r.condition)} · ${esc(r.effect)}${claves.has(claveRegla(r)) ? ' · editada aquí' : ''} · tocar para editar</small>`;
    b.onclick = () => editarRegla(i);
    cont.append(b);
  }
  txt('reglasCuenta', vistas === REGLAS.length ? REGLAS.length + ' restricciones'
    : vistas + ' de ' + REGLAS.length + ' restricciones');
}

/* ---------- el editor ---------- */

const TIPOS_EFECTO: [string, string][] = [
  ['X', 'No se puede usar'],
  ['MAX', 'Solo admite hasta un tamaño'],
  ['NO', 'No admite ciertos grupos o modelos'],
  ['MOVE', 'Restricción de movimiento (salida o remolque)'],
  ['TXT', 'Otra condición, escrita a mano'],
];

function opcionesPosiciones(sel: HTMLSelectElement, valor: string): void {
  sel.replaceChildren();
  const ids = Object.keys(DATOS_BASE.positions).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  for (const id of ids) {
    const o = document.createElement('option');
    o.value = id; o.textContent = id;
    sel.append(o);
  }
  sel.value = valor || ids[0];
}

function chipsCondicion(cont: HTMLElement, marcadas: Set<string>): void {
  cont.replaceChildren();
  const fila = (titulo: string, lista: string[]): void => {
    const t = document.createElement('span');
    t.className = 'chipsTitulo';
    t.textContent = titulo;
    cont.append(t);
    for (const x of lista) chip(x);
  };
  const chip = (t: string): void => {
    const l = document.createElement('label');
    l.className = 'chipChk';
    l.innerHTML = `<input type="checkbox" value="${esc(t)}"${marcadas.has(t) ? ' checked' : ''}><span>${esc(t)}</span>`;
    cont.append(l);
  };
  fila('Tamaño', [...CATS]);
  /* el grupo B es lo mismo que el tamaño B: no se repite */
  fila('Grupo', GRUPOS.filter((g) => !(CATS as readonly string[]).includes(g)));
}

function editarRegla(i: number): void {
  editando = i;
  const r: ReglaCruda = i >= 0 ? REGLAS[i]
    : { source: EST.seleccion.size ? RED.ids[[...EST.seleccion][0]] : '', target: '', condition: 'Any', effect: 'X' };
  txt('editorTitulo', i >= 0 ? 'Cambiar la restricción ' + r.source + ' → ' + r.target : 'Nueva restricción');
  opcionesPosiciones($('edOrigen') as HTMLSelectElement, r.source);
  opcionesPosiciones($('edAfectada') as HTMLSelectElement, r.target);

  const u = r.condition.toUpperCase().replace(/\s+/g, '');
  const cualquiera = !u || u === 'ANY';
  ($('edCualquiera') as HTMLInputElement).checked = cualquiera;
  ($('edAlgunos') as HTMLInputElement).checked = !cualquiera;
  ($('edRemoto') as HTMLInputElement).checked = u.includes('REMOTO');
  chipsCondicion($('edChips'), new Set(cualquiera ? [] : u.replace(/REMOTO/g, '').split(',').filter(Boolean)));

  const e = r.effect.trim(), E = e.toUpperCase();
  let tipo = 'TXT', extra = e;
  if (E === 'X') { tipo = 'X'; extra = ''; }
  else if (E.startsWith('MOVE:')) { tipo = 'MOVE'; extra = e.slice(5).trim(); }
  else if (/^MAX\s*[B-F]/.test(E)) { tipo = 'MAX'; extra = E.replace(/^MAX\s*/, '')[0]; }
  else if (/^NO\s*/.test(E)) { tipo = 'NO'; extra = e.replace(/^no\s*/i, ''); }
  const selTipo = $('edEfecto') as HTMLSelectElement;
  selTipo.replaceChildren(...TIPOS_EFECTO.map(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; }));
  selTipo.value = tipo;
  const selMax = $('edMax') as HTMLSelectElement;
  selMax.replaceChildren(...CATS.map((c) => { const o = document.createElement('option'); o.value = c; o.textContent = 'Hasta tamaño ' + c; return o; }));
  selMax.value = tipo === 'MAX' ? extra : 'C';
  ($('edTexto') as HTMLInputElement).value = tipo === 'MAX' || tipo === 'X' ? '' : extra;

  $('edBorrar').hidden = i < 0;
  pintarReglas();
  vistaPreviaRegla();
}

/** Lo que el formulario dice ahora, como regla cruda; o un mensaje si falta algo. */
function reglaDelFormulario(): ReglaCruda | string {
  const source = ($('edOrigen') as HTMLSelectElement).value;
  const target = ($('edAfectada') as HTMLSelectElement).value;
  if (!source || !target) return 'Elige las dos posiciones.';
  if (source === target) return 'La posición que se ocupa y la afectada tienen que ser distintas.';
  let condition = 'Any';
  if (($('edAlgunos') as HTMLInputElement).checked) {
    const m = Array.from(document.querySelectorAll<HTMLInputElement>('#edChips input:checked')).map((x) => x.value);
    if (!m.length) return 'Marca al menos un tamaño o grupo, o elige «con cualquier avión».';
    condition = m.join(',') + (($('edRemoto') as HTMLInputElement).checked ? ' remoto' : '');
  }
  const tipo = ($('edEfecto') as HTMLSelectElement).value;
  const texto = ($('edTexto') as HTMLInputElement).value.trim();
  let effect = 'X';
  if (tipo === 'MAX') effect = 'max ' + ($('edMax') as HTMLSelectElement).value;
  else if (tipo === 'NO') { if (!texto) return 'Escribe qué grupos o modelos no admite (por ejemplo C5, C6).'; effect = 'No ' + texto; }
  else if (tipo === 'MOVE') { if (!texto) return 'Describe la restricción de movimiento.'; effect = 'MOVE:' + texto; }
  else if (tipo === 'TXT') { if (!texto) return 'Escribe la condición.'; effect = texto; }
  return { source, target, condition, effect };
}

function vistaPreviaRegla(): void {
  const tipo = ($('edEfecto') as HTMLSelectElement).value;
  $('edMaxCaja').hidden = tipo !== 'MAX';
  $('edTextoCaja').hidden = !(tipo === 'NO' || tipo === 'MOVE' || tipo === 'TXT');
  txt('edTextoEtiqueta', tipo === 'NO' ? 'Grupos o modelos que no admite (separados por coma)'
    : tipo === 'MOVE' ? 'Cómo queda el movimiento' : 'La condición');
  ($('edTexto') as HTMLInputElement).placeholder = tipo === 'NO' ? 'C5, C6' : tipo === 'MOVE' ? 'sale hacia la derecha pasando por G6' : '';
  $('edChipsCaja').hidden = !($('edAlgunos') as HTMLInputElement).checked;
  const r = reglaDelFormulario();
  const p = $('edVista');
  p.textContent = typeof r === 'string' ? r : describirRegla(r);
  p.classList.toggle('falta', typeof r === 'string');
}

function guardarRegla(): void {
  const r = reglaDelFormulario();
  if (typeof r === 'string') { avisar(r); return; }
  const repetida = REGLAS.findIndex((x, i) => i !== editando && claveRegla(x) === claveRegla(r));
  if (repetida >= 0) { avisar('Esa restricción ya existe.'); return; }
  if (editando >= 0) REGLAS[editando] = r; else REGLAS.push(r);
  editando = -2;
  aplicarReglas();
  pintarReglas();
  avisar('Restricción guardada: ' + describirRegla(r));
}

function borrarRegla(): void {
  if (editando < 0) return;
  const r = REGLAS[editando];
  const b = $('edBorrar');
  /* se pide un segundo toque en vez de un cuadro de confirmación del navegador */
  if (b.dataset.seguro !== '1') {
    b.dataset.seguro = '1';
    b.textContent = 'Toca otra vez para borrarla';
    setTimeout(() => { b.dataset.seguro = ''; b.textContent = 'Borrar'; }, 3000);
    return;
  }
  b.dataset.seguro = ''; b.textContent = 'Borrar';
  REGLAS.splice(editando, 1);
  editando = -2;
  aplicarReglas();
  pintarReglas();
  avisar('Restricción borrada: ' + r.source + ' → ' + r.target + '.');
}

function restaurarReglas(): void {
  const b = $('reglasRestaurar');
  if (b.dataset.seguro !== '1') {
    b.dataset.seguro = '1';
    b.textContent = 'Toca otra vez: se pierden los cambios';
    setTimeout(() => { b.dataset.seguro = ''; b.textContent = '↺ Volver a las del archivo'; }, 3000);
    return;
  }
  b.dataset.seguro = ''; b.textContent = '↺ Volver a las del archivo';
  REGLAS = copiaReglas(DATOS_BASE.rules);
  aplicarReglas();
  pintarReglas();
  avisar('Se volvió a las restricciones del archivo.');
}

/** Baja un reglas.json completo, listo para reemplazar datos/reglas.json. */
function exportarReglas(): void {
  const d = { positions: DATOS_BASE.positions, models: DATOS_BASE.models, rules: REGLAS };
  const blob = new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'reglas.json';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function importarReglas(archivo: File): void {
  archivo.text().then((t) => {
    const j = JSON.parse(t);
    const l = Array.isArray(j) ? j : j && j.rules;
    if (!Array.isArray(l) || !l.every(esReglaValida)) throw new Error('formato');
    const desconocidas = l.filter((r: ReglaCruda) => !DATOS_BASE.positions[r.source] || !DATOS_BASE.positions[r.target]).length;
    REGLAS = copiaReglas(l);
    aplicarReglas();
    pintarReglas();
    avisar('Se cargaron ' + l.length + ' restricciones' +
      (desconocidas ? '; ' + desconocidas + ' nombran posiciones que no existen y no se aplican.' : '.'));
  }).catch(() => avisar('Ese archivo no parece un reglas.json: no se cambió nada.'));
}

function conectarReglas(): void {
  $('miReglas').onclick = () => abrirReglas();
  $('hojaReglas').onclick = () => {
    const e = [...EST.seleccion];
    abrirReglas(e.length === 1 ? RED.ids[e[0]] : '');
  };
  $('cerrarReglas').onclick = () => abrir('reglas', false);
  ($('reglasBuscar') as HTMLInputElement).oninput = pintarReglas;
  $('reglasNueva').onclick = () => editarRegla(-1);
  $('reglasExportar').onclick = exportarReglas;
  $('reglasImportar').onclick = () => ($('reglasArchivo') as HTMLInputElement).click();
  ($('reglasArchivo') as HTMLInputElement).onchange = (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) importarReglas(f);
    (e.target as HTMLInputElement).value = '';
  };
  $('reglasRestaurar').onclick = restaurarReglas;
  $('edGuardar').onclick = guardarRegla;
  $('edCancelar').onclick = () => { editando = -2; pintarReglas(); };
  $('edBorrar').onclick = borrarRegla;
  for (const id of ['edOrigen', 'edAfectada', 'edEfecto', 'edMax', 'edTexto', 'edCualquiera', 'edAlgunos', 'edRemoto'])
    $(id).addEventListener('input', vistaPreviaRegla);
  $('edChips').addEventListener('change', vistaPreviaRegla);
}
