/* Interfaz · gestos: arrastrar, pellizcar, rueda y toque.

   Todo lo que el gesto hace es mover tres números de la cámara y pedir un repintado.
   El repintado ocurre una sola vez por cuadro, aunque el dedo mande 120 eventos. */

const punteros = new Map<number, { x: number; y: number }>();
let abajo: { x: number; y: number; psn: number; movido: boolean } | null = null;
let pellizco: { d: number; k: number; wx: number; wy: number } | null = null;
let soltarTimer = 0;
/** Velocidad del arrastre (px por ms), para que el mapa siga un poco al soltar. */
let vel = { x: 0, y: 0, t: 0 };
let toque = { x: 0, y: 0, t: 0 };

function impulso(): void {
  if (performance.now() - vel.t > 60 || Math.hypot(vel.x, vel.y) < 0.25 || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  let ant = performance.now(), x = vel.x, y = vel.y;
  moviendo(true);
  const paso = (a: number): void => {
    const dt = Math.min(40, a - ant); ant = a;
    CAM.cx -= (x * dt) / CAM.k; CAM.cy -= (y * dt) / CAM.k;
    const f = Math.exp(-dt / 210); x *= f; y *= f;
    enBordes(); marcarSucio();
    if (window.__fondoCam) window.__fondoCam();
    if (Math.hypot(x, y) > 0.02) animacion = requestAnimationFrame(paso); else moviendo(false);
  };
  animacion = requestAnimationFrame(paso);
}
/** El mapa no se deja perder fuera de la pantalla. */
function enBordes(): void {
  CAM.cx = Math.max(0, Math.min(MUNDO.w, CAM.cx));
  CAM.cy = Math.max(0, Math.min(MUNDO.h, CAM.cy));
}

function moviendo(on: boolean): void {
  clearTimeout(soltarTimer);
  if (on) {
    if (!EST.moviendo) { EST.moviendo = true; fijarDensidad(true); marcarSucio(); }
  } else {
    soltarTimer = window.setTimeout(() => {
      EST.moviendo = false;
      fijarDensidad(false);
      marcarSucio();
    }, 80);
  }
}

const limitarK = (k: number): number => Math.max(CAM.kMin, Math.min(CAM.kMax, k));

function zoomEn(f: number, sx: number, sy: number): void {
  const [wx, wy] = aMundo(sx, sy);
  CAM.k = limitarK(CAM.k * f);
  CAM.cx = wx - (sx - CAM.vw / 2) / CAM.k;
  CAM.cy = wy - (sy - CAM.vh / 2) / CAM.k;
  moviendo(true); marcarSucio(); moviendo(false);
  if (window.__fondoCam) window.__fondoCam();
}

function encuadrar(x0: number, y0: number, x1: number, y1: number, margen = 60, ms = 420): void {
  const w = x1 - x0 + 2 * margen, h = y1 - y0 + 2 * margen;
  const k = limitarK(Math.min(CAM.vw / w, CAM.vh / h));
  irA((x0 + x1) / 2, (y0 + y1) / 2, k, ms);
}

let animacion = 0;
function irA(cx: number, cy: number, k: number, ms = 420): void {
  cancelAnimationFrame(animacion);
  if (!isFinite(cx) || !isFinite(cy) || !(k > 0)) return;
  if (!(ms > 0)) {
    CAM.cx = cx; CAM.cy = cy; CAM.k = k;
    moviendo(false); marcarSucio();
    if (window.__fondoCam) window.__fondoCam();
    return;
  }
  const s = { cx: CAM.cx, cy: CAM.cy, k: CAM.k }, t0 = performance.now();
  moviendo(true);
  const paso = (ahora: number): void => {
    const u = Math.max(0, Math.min(1, (ahora - t0) / ms));
    const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    CAM.cx = s.cx + (cx - s.cx) * e;
    CAM.cy = s.cy + (cy - s.cy) * e;
    CAM.k = s.k * Math.pow(k / s.k, e);
    marcarSucio();
    if (window.__fondoCam) window.__fondoCam();
    if (u < 1) animacion = requestAnimationFrame(paso);
    else moviendo(false);
  };
  animacion = requestAnimationFrame(paso);
}

function conectarGestos(el: HTMLElement, alTocar: (psn: number) => void): void {
  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture(e.pointerId);
    punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
    cancelAnimationFrame(animacion);
    vel = { x: 0, y: 0, t: 0 };
    if (punteros.size === 1) {
      abajo = { x: e.clientX, y: e.clientY, psn: posicionEn(e.clientX, e.clientY), movido: false };
    } else if (punteros.size === 2) {
      if (abajo) abajo.movido = true;
      const [a, b] = [...punteros.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const [wx, wy] = aMundo(mx, my);
      pellizco = { d: Math.hypot(a.x - b.x, a.y - b.y), k: CAM.k, wx, wy };
    }
  });

  el.addEventListener('pointermove', (e) => {
    const pr = punteros.get(e.pointerId);
    if (!pr) return;
    const dx = e.clientX - pr.x, dy = e.clientY - pr.y;
    pr.x = e.clientX; pr.y = e.clientY;
    if (punteros.size === 1 && abajo) {
      if (!abajo.movido && Math.hypot(e.clientX - abajo.x, e.clientY - abajo.y) > 7) abajo.movido = true;
      if (!abajo.movido) return;
      CAM.cx -= dx / CAM.k;
      CAM.cy -= dy / CAM.k;
      const ah = performance.now(), dt = Math.max(4, ah - (vel.t || ah - 16));
      vel = { x: vel.x * 0.6 + (dx / dt) * 0.4, y: vel.y * 0.6 + (dy / dt) * 0.4, t: ah };
      enBordes();
      moviendo(true); marcarSucio();
      if (window.__fondoCam) window.__fondoCam();
    } else if (punteros.size === 2 && pellizco) {
      const [a, b] = [...punteros.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      CAM.k = limitarK((pellizco.k * Math.hypot(a.x - b.x, a.y - b.y)) / pellizco.d);
      CAM.cx = pellizco.wx - (mx - CAM.vw / 2) / CAM.k;
      CAM.cy = pellizco.wy - (my - CAM.vh / 2) / CAM.k;
      moviendo(true); marcarSucio();
      if (window.__fondoCam) window.__fondoCam();
    }
  });

  const fin = (e: PointerEvent, cancelado: boolean): void => {
    if (punteros.size === 1 && abajo && !abajo.movido && !cancelado && abajo.psn >= 0) alTocar(abajo.psn);
    else if (punteros.size === 1 && abajo && !abajo.movido && !cancelado) {   /* doble toque en un sitio vacío: acercar */
      const ah = performance.now();
      if (ah - toque.t < 320 && Math.hypot(e.clientX - toque.x, e.clientY - toque.y) < 30) {
        const [wx, wy] = aMundo(e.clientX, e.clientY), k2 = limitarK(CAM.k * 1.9);
        irA(wx - (e.clientX - CAM.vw / 2) / k2, wy - (e.clientY - CAM.vh / 2) / k2, k2, 260);
        toque.t = 0;
        punteros.delete(e.pointerId); abajo = null;
        return;
      }
      toque = { x: e.clientX, y: e.clientY, t: ah };
    }
    const tira = punteros.size === 1 && !!abajo && abajo.movido && !cancelado && !pellizco;
    punteros.delete(e.pointerId);
    if (punteros.size < 2) pellizco = null;
    if (!punteros.size) { abajo = null; moviendo(false); if (tira) impulso(); }
  };
  el.addEventListener('pointerup', (e) => fin(e, false));
  el.addEventListener('pointercancel', (e) => fin(e, true));
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomEn(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
  }, { passive: false });
}
