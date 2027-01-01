/* Interfaz · el estado de lo que se está mirando. */

interface Esquema {
  W: number;
  H: number;
  pos: Record<string, { x: number; y: number; rot: number }>;
  zonas: { key: string; t: string; x: number; y: number; w: number; h: number }[];
  edificios: { key?: string; t?: string; x: number; y: number; w: number; h: number }[];
}
interface GeoDatos {
  W: number; H: number; S: number;
  lat0: number; lon0: number; EMIN: number; NMAX: number; KX: number; KY: number;
  pos: Record<string, { x: number; y: number; rot: number; est?: number }>;
  rw: Record<string, [number, number]>;
  taxi: { name?: string; w?: number; pts: [number, number][] }[];
  spots: { id: string; x: number; y: number }[];
  blds: { pts: [number, number][]; name?: string }[];
}
interface FlotaDatos {
  acft: Record<string, { b: number; l: number; sw?: number; epos?: number[]; rear?: number; rear3?: number; prop?: number; nose?: number; high?: number; turbo?: number; w?: number }>;
  enverg: Record<string, number>;
  env_std: Record<string, number>;
  /** Nombre corriente de los modelos: '32N' es A320neo. */
  nombres?: Record<string, string>;
}

const EST = {
  /** Posiciones elegidas, por índice. */
  seleccion: new Set<number>(),
  /** Avión elegido, si lo hay. */
  modelo: null as string | null,
  /** Categoría elegida, si no hay modelo. */
  cat: -1,
  /* abre en el esquema; el mapa real se pide con el botón de la barra */
  vista: 'esquema' as 'real' | 'esquema',
  tamano: 'cat' as 'cat' | 'real',
  capas: { plataformas: true, pistas: true, edificios: true, rotulos: true, fondo: false },
  /** Atenuar las posiciones donde el avión elegido no cabe. */
  atenuarNoCaben: true,
  /** De a una por defecto; con esto encendido se pueden elegir varias a la vez. */
  multiple: false,
  moviendo: false,
};

/** Resultado del motor para la selección actual, recalculado solo cuando cambia. */
const AFECTADAS = new Map<number, Afectacion>();
/** Las G no se cierran entre sí: se tapan las salidas.  `der` = por la G6, `izq` = hacia abajo por la G4; true si sigue libre. */
interface Salida { der: boolean; izq: boolean; por?: string }
/** Combinaciones que dejan una G sin poder moverse ni remolcarse: las mismas del mapa grande (`computeAllAffected`). */
const G_QUIETA: [string[], string[]][] = [
  [['G6'], ['G2']], [['G5'], ['G3']], [['G7', 'G9'], ['G8']], [['G4', 'G6'], ['G2', 'G3', 'G5', 'G7', 'G8', 'G9']],
  [['G6', 'G7'], ['G3', 'G5', 'G8', 'G9']], [['G6', 'G9'], ['G3', 'G5']],
];
const SALIDAS = new Map<number, Salida>();
function salidaDe(k: number): Salida | null {
  const t = RED.rEfeTxt[k];
  if (!/^MOVE:/i.test(t)) return null;
  return { der: !/(ocupa|cierra|condiciona)[^;.]*(derecha|por G6)/i.test(t), izq: !/(bloquea|cierra|condiciona)[^;.]*(abajo|por G4)/i.test(t) };
}
function fraseSalida(q: Salida): string {
  return q.der && q.izq ? 'sale solo por la G6 o por la G4' : q.der ? 'solo sale por la G6, hacia la derecha' : q.izq ? 'solo sale por la G4, hacia abajo' : 'no se puede mover ni remolcar';
}
/** Posiciones donde cabe el avión elegido. */
const CABEN = new Set<number>();
let afectadasFirma = '';

/** La categoría con la que se evalúa una posición ahora mismo. */
function catDeTrabajo(p: number): number {
  if (EST.modelo) {
    const c = RED.catDeModelo.get(EST.modelo);
    if (c !== undefined) return c;
  }
  if (EST.cat >= 0) return EST.cat;
  return catAsumida(p);
}

/** ¿Hay un avión elegido (modelo o categoría)? */
const hayAvion = (): boolean => !!EST.modelo || EST.cat >= 0;

function recalcular(): void {
  const firma = [...EST.seleccion].join(',') + '|' + (EST.modelo || '') + '|' + EST.cat;
  if (firma === afectadasFirma) return;
  afectadasFirma = firma;

  CABEN.clear();
  if (hayAvion()) {
    const c = EST.modelo ? RED.catDeModelo.get(EST.modelo) ?? -1 : EST.cat;
    for (const p of dondeCabe(c)) CABEN.add(p);
  }

  if (typeof marcarE15 === 'function') marcarE15();
  AFECTADAS.clear();
  SALIDAS.clear();
  for (const p of EST.seleccion) for (let i = RED.rDesdeOff[p]; i < RED.rDesdeOff[p + 1]; i++) {
    const k = RED.rDesde[i], q = salidaDe(k), d = RED.rDestino[k];
    if (!q || d === p || EST.seleccion.has(d)) continue;
    const a = SALIDAS.get(d);
    SALIDAS.set(d, a ? { der: a.der && q.der, izq: a.izq && q.izq } : q);
  }
  const salida: Afectacion[] = [];
  for (const p of EST.seleccion) {
    const cat = hayAvion() && cabe(p, catDeTrabajo(p)) ? catDeTrabajo(p) : catAsumida(p);
    if (hayAvion() && !cabe(p, cat)) continue;    /* ese avión no entra ahí: no cierra nada */
    const n = afectadasDe(p, cat, EST.modelo, salida);
    for (let i = 0; i < n; i++) {
      const a = salida[i];
      if (EST.seleccion.has(a.psn)) continue;
      const ya = AFECTADAS.get(a.psn);
      if (!ya || (ya.efecto !== Efecto.Cerrada && a.efecto === Efecto.Cerrada))
        AFECTADAS.set(a.psn, { ...a });
    }
  }
  /* las G: quién queda quieta, y la G4 con la G6 ocupada, que solo sale hacia abajo */
  const ps = (l: string[]): number[] => l.map((x) => RED.indice.get(x)!);
  for (const [con, L] of G_QUIETA) if (ps(con).every((p) => EST.seleccion.has(p))) for (const d of ps(L))
    if (!EST.seleccion.has(d)) SALIDAS.set(d, { der: false, izq: false, por: con.length > 1 ? 'mientras la ' + con.join(' y la ') + ' estén ocupadas' : '' });
  const [g4, g6] = ps(['G4', 'G6']);
  if (EST.seleccion.has(g6) && !EST.seleccion.has(g4)) {
    SALIDAS.set(g4, { der: false, izq: true });
    if (!AFECTADAS.has(g4)) AFECTADAS.set(g4, { psn: g4, efecto: Efecto.Movimiento, maxCat: 4, origen: g6, regla: RED.rDesde[RED.rDesdeOff[g6]] });
  }
}
