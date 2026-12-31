/* Interfaz · la foto aérea del fondo.

   La misma del mapa grande: ortoimagen Bogotá 2025 de IDECA (CC BY 4.0) ya sin aviones, equipos ni puentes extendidos, con los
   puntos de parada a la vista.  No se copia aquí: se lee de la página publicada de ese mapa (carpeta simulacion/piso/).
   Vive fuera del lienzo, en su propia capa, y se mueve con una sola transformación.
   - `n0`  todo el aeropuerto a 2 m por punto
   - `a`   cuadros de 256 m a 25 cm;  `b` cuadros de 64 m a 8 cm, solo plataformas
   - `r`   lo que esa foto no cubre (la zona de mantenimiento G y el borde del mapa): recreado con el mapa abierto y texturas de la misma
           foto (herramientas/zona_g.py); este sí es de aquí, carpeta piso/ de la aplicación
   Arranca APAGADA: esta aplicación responde con el mapa de vectores y no pide nada a la red al abrir. */

interface Window { __fondoCam?: () => void; }
interface PisoDatos {
  v: string; a: [number, number][]; b: [number, number][]; r: [number, number][]; vr: string;
  /** Puentes recogidos: rotonda y punta, en metros. */
  pu: [number, number, number, number][];
  /** Brazos fijos cortos de la Terminal 2, en metros. */
  br: [number, number][][];
  /** Puntos de parada: x, y (metros), rumbo y a cuántos metros va cada barra. */
  ma: Record<string, [number, number, number, number[]]>;
}

let PISO: PisoDatos;
let capaFondo: HTMLElement;
let encendida = false;
let temporizador = 0;
type Capa = 'a' | 'b' | 'r';
const LADO = { a: 512, b: 128, r: 512 }, ENCIMA = { a: 2, b: 3, r: 5 };
const hayCuadro = { a: new Set<string>(), b: new Set<string>(), r: new Set<string>() };
const puestos = { a: new Map<string, HTMLImageElement>(), b: new Map<string, HTMLImageElement>(), r: new Map<string, HTMLImageElement>() };
const fallidos = new Map<string, number>();
let general: HTMLImageElement | null = null, relleno: HTMLImageElement | null = null;
let avisoFallo: ((m: string) => void) | null = null;

const baseFoto = (): string => (/\.github\.io$/.test(location.hostname) ? '' : 'https://bikut4.github.io') +
  '/mapa-psn-el-dorado-ocupacion/simulacion/piso/';
/** En la app instalada van al lado; el archivo suelto los toma de la página publicada. */
const basePropia = (): string => /^http/.test(location.protocol) && /\/app\//.test(location.pathname) ? './piso/'
  : 'https://bikut4.github.io/restricciones-psn-el-dorado/dist/app/piso/';
const urlCuadro = (n: string): string => n[0] === 'r' ? basePropia() + n + '.webp?v=' + PISO.vr : baseFoto() + n + '.webp?v=' + PISO.v;

function iniciarFondo(el: HTMLElement, p: PisoDatos): void {
  PISO = p;
  capaFondo = el;
  for (const k of ['a', 'b', 'r'] as const) for (const [x, y] of p[k]) hayCuadro[k].add(x + '_' + y);
  window.__fondoCam = () => {
    if (EST.vista !== 'real' || !encendida) return;
    capaFondo.style.transform =
      `translate3d(${CAM.vw / 2 - CAM.cx * CAM.k}px,${CAM.vh / 2 - CAM.cy * CAM.k}px,0) scale(${CAM.k})`;
    clearTimeout(temporizador);
    temporizador = window.setTimeout(ponerCuadros, 90);
  };
}

function cuadro_(n: string, x: number, y: number, w: number, h: number, z: number): HTMLImageElement {
  const i = document.createElement('img');
  i.alt = '';
  i.decoding = 'async';
  i.style.cssText = `position:absolute;z-index:${z};left:${x - 0.1}px;top:${y - 0.1}px;width:${w + 0.2}px;height:${h + 0.2}px`;
  i.src = urlCuadro(n);
  return i;
}

function ponerCuadros(): void {
  if (EST.vista !== 'real' || !encendida) return;
  if (!relleno) {
    relleno = cuadro_('r0', 0, 0, GEO.W, GEO.H, 4);
    relleno.onerror = () => { relleno?.remove(); relleno = null; setTimeout(ponerCuadros, 20000); };
    capaFondo.append(relleno);
  }
  if (!general) {
    general = cuadro_('n0', 512, 0, 11264, 7680, 1);
    general.onerror = () => {
      general?.remove(); general = null;
      if (avisoFallo) avisoFallo('No se pudo traer la foto. El mapa funciona igual sin ella.');
      setTimeout(ponerCuadros, 20000);
    };
    capaFondo.append(general);
  }
  const q = CAM.k * Math.min(2, window.devicePixelRatio || 1);
  capaCuadros('r', q > 0.3);
  capaCuadros('a', q > 0.42);
  capaCuadros('b', q > 2.1);
}

/** Pone los cuadros que se ven, primero los del centro, y quita los que quedaron lejos. */
function capaCuadros(k: Capa, van: boolean): void {
  const M = puestos[k], L = LADO[k];
  if (!van) { for (const i of M.values()) i.remove(); M.clear(); return; }
  const cw = CAM.vw / CAM.k / 2 + L * 0.3, ch = CAM.vh / CAM.k / 2 + L * 0.3;
  const x0 = Math.floor((CAM.cx - cw) / L), x1 = Math.floor((CAM.cx + cw) / L);
  const y0 = Math.floor((CAM.cy - ch) / L), y1 = Math.floor((CAM.cy + ch) / L);
  for (const [n, i] of M) {
    const [x, y] = n.split('_').map(Number);
    if (x < x0 - 1 || x > x1 + 1 || y < y0 - 1 || y > y1 + 1) { i.remove(); M.delete(n); }
  }
  const faltan: [string, number, number, number][] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const n = x + '_' + y;
    if (hayCuadro[k].has(n) && !M.has(n) && !((fallidos.get(k + n) || 0) > Date.now()))
      faltan.push([n, x, y, Math.hypot((x + 0.5) * L - CAM.cx, (y + 0.5) * L - CAM.cy)]);
  }
  faltan.sort((a, b) => a[3] - b[3]);
  for (const [n, x, y] of faltan) {
    const i = cuadro_(k + n, x * L, y * L, L, L, ENCIMA[k]);
    i.onerror = () => { i.remove(); M.delete(n); fallidos.set(k + n, Date.now() + 6000); setTimeout(ponerCuadros, 6500); };   /* se vuelve a pedir solo */
    capaFondo.append(i);
    M.set(n, i);
  }
}

function encenderFoto(on: boolean): void {
  encendida = on;
  document.body.classList.toggle('conFoto', on && EST.vista === 'real');
  if (!on) return;
  if (window.__fondoCam) window.__fondoCam();
  ponerCuadros();
}

/** Baja la vista general y el detalle medio de todo el aeropuerto; en la app instalada quedan guardados. */
async function precargarFoto(avisar: (hechas: number, total: number) => void): Promise<boolean> {
  const cola = ['r0', 'n0', ...PISO.r.map(([x, y]) => 'r' + x + '_' + y), ...PISO.a.map(([x, y]) => 'a' + x + '_' + y)], total = cola.length;
  let hechas = 0, malas = 0, sig = 0;
  const obrero = async (): Promise<void> => {
    while (sig < total && malas < 8) {
      const n = cola[sig++];
      await new Promise<void>((res) => {
        const i = new Image();
        i.onload = () => res();
        i.onerror = () => { malas++; res(); };
        setTimeout(res, 15000);
        i.src = urlCuadro(n);
      });
      if (++hechas % 3 === 0 || hechas === total) avisar(hechas, total);
    }
  };
  await Promise.all(Array.from({ length: 5 }, obrero));
  return malas === 0;
}
