"use strict";
/* Núcleo · tipos y constantes.
   Sin DOM: este archivo también se compila dentro del hilo de cálculo. */
/** Las cinco categorías OACI que usa El Dorado, en orden de tamaño. */
const CATS = ['B', 'C', 'D', 'E', 'F'];
/** Índice numérico de la categoría: B=0 … F=4.  −1 si no es una categoría. */
const catIdx = (c) => c === 'B' ? 0 : c === 'C' ? 1 : c === 'D' ? 2 : c === 'E' ? 3 : c === 'F' ? 4 : -1;
/** Cuántas palabras de 32 bits hace falta para un conjunto de n posiciones. */
const palabras = (n) => (n + 31) >> 5;

"use strict";
/* Núcleo · la red de posiciones y reglas, compilada a tablas numéricas.

   La versión anterior recorría las 150 reglas comparando textos en cada repintado.
   Aquí las reglas se compilan una vez a arreglos de enteros con un índice por posición
   de origen, así que preguntar «qué cierra la 38» es recorrer tres o cuatro enteros.
   Eso es lo que permite simular meses de operación sin que se note. */
/** Los 15 grupos físicos de aeronave que nombran las reglas (B, C1…C6, D1, D2, E1…E4, F1, F2). */
let GRUPOS = [];
const bitGrupo = (g) => {
    const i = GRUPOS.indexOf(g);
    return i < 0 ? 0 : 1 << i;
};
const bitCat = (c) => {
    const i = catIdx(c);
    return i < 0 ? 0 : 1 << i;
};
let RED;
function compilarRed(d) {
    GRUPOS = Object.keys(d.models);
    const ids = Object.keys(d.positions);
    const n = ids.length;
    const indice = new Map();
    ids.forEach((id, i) => indice.set(id, i));
    const min = new Uint8Array(n);
    const max = new Uint8Array(n);
    const tipo = new Uint8Array(n);
    const esContacto = new Uint8Array(n);
    const esRemota = new Uint8Array(n);
    const esCarga = new Uint8Array(n);
    const puerta = new Array(n).fill(null);
    for (let i = 0; i < n; i++) {
        const p = d.positions[ids[i]];
        const id = ids[i];
        min[i] = Math.max(0, catIdx(p.min));
        max[i] = Math.max(0, catIdx(p.max));
        const g = p.gate || '';
        tipo[i] = g === 'Remote' ? 1 : g === 'Cargo' ? 2 : g === 'Manto' ? 3 : g === 'Recinto' ? 4 : 0;
        if (tipo[i] === 0)
            puerta[i] = g || id;
        const enT2 = /^F\d+$/.test(id), enCarga = /^E/.test(id);
        esCarga[i] = enCarga ? 1 : 0;
        esContacto[i] = enT2 ? 1 : enCarga ? 0 : tipo[i] === 0 ? 1 : 0;
        esRemota[i] = enT2 ? 0 : enCarga ? 1 : tipo[i] === 1 ? 1 : 0;
    }
    const porNombre = Array.from({ length: n }, (_, i) => i)
        .sort((a, b) => ids[a].localeCompare(ids[b], undefined, { numeric: true }));
    const rank = new Int32Array(n);
    porNombre.forEach((p, r) => { rank[p] = r; });
    /* modelos */
    const grupoDeModelo = new Map();
    const catDeModelo = new Map();
    for (const g of GRUPOS) {
        const bit = bitGrupo(g);
        const c = catIdx(g[0]);
        for (const m of d.models[g]) {
            grupoDeModelo.set(m, (grupoDeModelo.get(m) || 0) | bit);
            if (!catDeModelo.has(m) && c >= 0)
                catDeModelo.set(m, c);
        }
    }
    const grupoCat = new Uint16Array(n * 5);
    for (let i = 0; i < n; i++)
        for (const g of d.positions[ids[i]].groups || GRUPOS) {
            const c = catIdx(g[0]);
            if (c >= 0)
                grupoCat[i * 5 + c] |= bitGrupo(g);
        }
    /* reglas */
    const rs = d.rules.filter((r) => indice.has(r.source) && indice.has(r.target));
    const m = rs.length;
    const red = {
        ids, indice, n, min, max, tipo, puerta, esContacto, esRemota, esCarga, rank,
        m,
        rOrigen: new Uint16Array(m),
        rDestino: new Uint16Array(m),
        rCatCond: new Uint8Array(m),
        rGrpCond: new Uint16Array(m),
        rGrpCatCond: new Uint8Array(m),
        grupoCat,
        rAny: new Uint8Array(m),
        rEfecto: new Uint8Array(m),
        rMaxCat: new Uint8Array(m),
        rNoGrp: new Uint16Array(m),
        rNoModelos: new Array(m).fill(null),
        rCondTxt: new Array(m).fill(''),
        rEfeTxt: new Array(m).fill(''),
        rDesdeOff: new Int32Array(n + 1),
        rDesde: new Int32Array(m),
        rHaciaOff: new Int32Array(n + 1),
        rHacia: new Int32Array(m),
        grupoDeModelo, catDeModelo,
    };
    for (let k = 0; k < m; k++) {
        const r = rs[k];
        red.rOrigen[k] = indice.get(r.source);
        red.rDestino[k] = indice.get(r.target);
        red.rCondTxt[k] = r.condition;
        red.rEfeTxt[k] = r.effect;
        /* --- condición --- */
        const u = r.condition.toUpperCase().replace(/\s+/g, '');
        if (u === 'ANY') {
            red.rAny[k] = 1;
        }
        else if (!u.startsWith('MAX') && !u.startsWith('NO')) {
            for (const t of u.replace(/REMOTO/g, '').split(',')) {
                if (!t)
                    continue;
                if (/^[BCDEF]$/.test(t))
                    red.rCatCond[k] |= bitCat(t);
                else {
                    red.rGrpCond[k] |= bitGrupo(t);
                    red.rGrpCatCond[k] |= bitCat(t[0]);
                }
            }
        }
        /* una condición que empieza por MAX o NO nunca activa: así era en la versión anterior */
        /* --- efecto --- */
        const e = r.effect.trim();
        const E = e.toUpperCase();
        if (E.startsWith('MOVE:')) {
            red.rEfecto[k] = 4 /* Efecto.Movimiento */;
        }
        else if (E === 'X') {
            red.rEfecto[k] = 1 /* Efecto.Cerrada */;
        }
        else {
            const mx = E.match(/^MAX\s*([B-F])/);
            if (mx) {
                red.rEfecto[k] = 2 /* Efecto.Limitada */;
                red.rMaxCat[k] = catIdx(mx[1]);
            }
            else {
                const no = E.match(/^NO\s*(.+)$/);
                if (no) {
                    red.rEfecto[k] = 3 /* Efecto.SinModelos */;
                    const lista = no[1].replace(/\s+/g, '').split(',').filter(Boolean);
                    const modelos = [];
                    for (const t of lista) {
                        const b = bitGrupo(t);
                        if (b)
                            red.rNoGrp[k] |= b;
                        else
                            modelos.push(t);
                    }
                    red.rNoModelos[k] = modelos.length ? modelos : null;
                }
                else {
                    /* texto libre: se puede usar, pero con una condición escrita a mano */
                    red.rEfecto[k] = 2 /* Efecto.Limitada */;
                    red.rMaxCat[k] = 4;
                }
            }
        }
    }
    /* índice por origen y su inverso por destino (CSR) */
    const csr = (de, off, lista) => {
        const cuenta = new Int32Array(n);
        for (let k = 0; k < m; k++)
            cuenta[de[k]]++;
        let acc = 0;
        for (let i = 0; i < n; i++) {
            off[i] = acc;
            acc += cuenta[i];
        }
        off[n] = acc;
        const cursor = off.slice(0, n);
        for (let k = 0; k < m; k++)
            lista[cursor[de[k]]++] = k;
    };
    csr(red.rOrigen, red.rDesdeOff, red.rDesde);
    csr(red.rDestino, red.rHaciaOff, red.rHacia);
    RED = red;
    return red;
}
/* ===================== consultas ===================== */
/** ¿Cabe un avión de esa categoría en esa posición? */
const cabe = (psn, cat) => cat >= 0 && psn >= 0 && cat >= RED.min[psn] && cat <= RED.max[psn];
/** La mayor categoría que admite la posición: lo que se asume cuando no hay avión elegido. */
const catAsumida = (psn) => RED.max[psn];
/**
 * Qué le hace a sus vecinas una posición ocupada.
 * `mgMask` = grupos del modelo exacto, o 0 si solo se conoce la categoría.
 * Devuelve el número de afectaciones escritas en `salida`.
 */
function afectadasDe(psn, cat, modelo, salida) {
    let cuantas = 0;
    if (psn < 0)
        return 0;
    /* un modelo que el mapa no conoce no tiene grupos: se trata como si solo se supiera
       la categoría, igual que hacía la versión anterior */
    const mgMask = modelo ? RED.grupoDeModelo.get(modelo) || 0 : 0;
    const bc = cat >= 0 ? 1 << cat : 0;
    const ini = RED.rDesdeOff[psn], fin = RED.rDesdeOff[psn + 1];
    for (let j = ini; j < fin; j++) {
        const k = RED.rDesde[j];
        /* ¿se activa? */
        let activa = RED.rAny[k] === 1;
        let quiza = false;
        if (!activa) {
            if (RED.rCatCond[k] & bc)
                activa = true;
            if (mgMask) {
                if (RED.rGrpCond[k] & mgMask)
                    activa = true;
            }
            else if (RED.rGrpCatCond[k] & bc) {
                activa = true;
                quiza = (RED.grupoCat[psn * 5 + cat] & ~RED.rGrpCond[k]) !== 0;
            }
        }
        if (!activa)
            continue;
        /* ¿qué efecto? */
        let efecto = RED.rEfecto[k];
        if (efecto === 1 /* Efecto.Cerrada */ && quiza)
            efecto = 5 /* Efecto.CerradaCondicional */;
        if (efecto === 3 /* Efecto.SinModelos */ && modelo) {
            const lista = RED.rNoModelos[k];
            const prohibido = (RED.rNoGrp[k] & mgMask) !== 0 || (lista !== null && lista.indexOf(modelo) >= 0);
            if (!prohibido)
                continue; /* ese avión sí puede: la regla no aplica */
            efecto = 1 /* Efecto.Cerrada */;
        }
        const destino = RED.rDestino[k];
        /* si dos reglas tocan la misma vecina, manda la más severa */
        let ya = -1;
        for (let q = 0; q < cuantas; q++)
            if (salida[q].psn === destino) {
                ya = q;
                break;
            }
        if (ya >= 0) {
            const a = salida[ya];
            if (a.efecto !== 1 /* Efecto.Cerrada */ && efecto === 1 /* Efecto.Cerrada */) {
                a.efecto = efecto;
                a.maxCat = RED.rMaxCat[k];
                a.origen = psn;
                a.regla = k;
            }
            continue;
        }
        if (!salida[cuantas])
            salida[cuantas] = { psn: 0, efecto: 0, maxCat: 0, origen: 0, regla: 0 };
        const a = salida[cuantas];
        a.psn = destino;
        a.efecto = efecto;
        a.maxCat = RED.rMaxCat[k];
        a.origen = psn;
        a.regla = k;
        cuantas++;
    }
    return cuantas;
}
/**
 * Versión rápida para la simulación: marca en un conjunto de bits las posiciones que
 * quedan CERRADAS, sin construir objetos ni explicaciones.  `delta` suma o resta,
 * para poder ocupar y liberar sin recalcular todo.
 */
function cerradasDe(psn, cat, cuenta, delta) {
    if (psn < 0)
        return;
    const bc = cat >= 0 ? 1 << cat : 0;
    const ini = RED.rDesdeOff[psn], fin = RED.rDesdeOff[psn + 1];
    for (let j = ini; j < fin; j++) {
        const k = RED.rDesde[j];
        if (RED.rEfecto[k] !== 1 /* Efecto.Cerrada */)
            continue;
        let activa = RED.rAny[k] === 1;
        if (!activa) {
            if (RED.rCatCond[k] & bc)
                activa = true;
            else if (RED.rGrpCatCond[k] & bc)
                activa = true;
        }
        if (activa)
            cuenta[RED.rDestino[k]] += delta;
    }
}
/**
 * La pregunta al revés: qué posiciones, al ocuparse, cierran o limitan a ésta.
 * Es lo que uno quiere saber parado en la posición: «¿quién me deja sin puesto?».
 */
function quienAfectaA(psn) {
    const salida = [];
    if (psn < 0)
        return salida;
    const ini = RED.rHaciaOff[psn], fin = RED.rHaciaOff[psn + 1];
    for (let j = ini; j < fin; j++) {
        const k = RED.rHacia[j];
        salida.push({
            origen: RED.rOrigen[k], regla: k,
            efecto: RED.rEfecto[k], maxCat: RED.rMaxCat[k],
        });
    }
    salida.sort((a, b) => (a.efecto === 1 /* Efecto.Cerrada */ ? 0 : 1) - (b.efecto === 1 /* Efecto.Cerrada */ ? 0 : 1) ||
        RED.rank[a.origen] - RED.rank[b.origen]);
    return salida;
}
/** En cuántas posiciones cabe un avión de esa categoría. */
function dondeCabe(cat) {
    const out = [];
    for (let p = 0; p < RED.n; p++)
        if (cabe(p, cat))
            out.push(p);
    return out;
}

"use strict";
/* Interfaz · el estado de lo que se está mirando. */
const EST = {
    /** Posiciones elegidas, por índice. */
    seleccion: new Set(),
    /** Avión elegido, si lo hay. */
    modelo: null,
    /** Categoría elegida, si no hay modelo. */
    cat: -1,
    /* abre en el esquema; el mapa real se pide con el botón de la barra */
    vista: 'esquema',
    tamano: 'cat',
    capas: { plataformas: true, pistas: true, edificios: true, rotulos: true, fondo: false },
    /** Atenuar las posiciones donde el avión elegido no cabe. */
    atenuarNoCaben: true,
    /** De a una por defecto; con esto encendido se pueden elegir varias a la vez. */
    multiple: false,
    moviendo: false,
};
/** Resultado del motor para la selección actual, recalculado solo cuando cambia. */
const AFECTADAS = new Map();
/** Combinaciones que dejan una G sin poder moverse ni remolcarse: las mismas del mapa grande (`computeAllAffected`). */
const G_QUIETA = [
    [['G6'], ['G2']], [['G5'], ['G3']], [['G7', 'G9'], ['G8']], [['G4', 'G6'], ['G2', 'G3', 'G5', 'G7', 'G8', 'G9']],
    [['G6', 'G7'], ['G3', 'G5', 'G8', 'G9']], [['G6', 'G9'], ['G3', 'G5']],
];
const SALIDAS = new Map();
function salidaDe(k) {
    const t = RED.rEfeTxt[k];
    if (!/^MOVE:/i.test(t))
        return null;
    return { der: !/(ocupa|cierra|condiciona)[^;.]*(derecha|por G6)/i.test(t), izq: !/(bloquea|cierra|condiciona)[^;.]*(abajo|por G4)/i.test(t) };
}
function fraseSalida(q) {
    return q.der && q.izq ? 'sale solo por la G6 o por la G4' : q.der ? 'solo sale por la G6, hacia la derecha' : q.izq ? 'solo sale por la G4, hacia abajo' : 'no se puede mover ni remolcar';
}
/** Posiciones donde cabe el avión elegido. */
const CABEN = new Set();
let afectadasFirma = '';
/** La categoría con la que se evalúa una posición ahora mismo. */
function catDeTrabajo(p) {
    if (EST.modelo) {
        const c = RED.catDeModelo.get(EST.modelo);
        if (c !== undefined)
            return c;
    }
    if (EST.cat >= 0)
        return EST.cat;
    return catAsumida(p);
}
/** ¿Hay un avión elegido (modelo o categoría)? */
const hayAvion = () => !!EST.modelo || EST.cat >= 0;
function recalcular() {
    const firma = [...EST.seleccion].join(',') + '|' + (EST.modelo || '') + '|' + EST.cat;
    if (firma === afectadasFirma)
        return;
    afectadasFirma = firma;
    CABEN.clear();
    if (hayAvion()) {
        const c = EST.modelo ? RED.catDeModelo.get(EST.modelo) ?? -1 : EST.cat;
        for (const p of dondeCabe(c))
            CABEN.add(p);
    }
    if (typeof marcarE15 === 'function')
        marcarE15();
    AFECTADAS.clear();
    SALIDAS.clear();
    for (const p of EST.seleccion)
        for (let i = RED.rDesdeOff[p]; i < RED.rDesdeOff[p + 1]; i++) {
            const k = RED.rDesde[i], q = salidaDe(k), d = RED.rDestino[k];
            if (!q || d === p || EST.seleccion.has(d))
                continue;
            const a = SALIDAS.get(d);
            SALIDAS.set(d, a ? { der: a.der && q.der, izq: a.izq && q.izq } : q);
        }
    const salida = [];
    for (const p of EST.seleccion) {
        const cat = hayAvion() && cabe(p, catDeTrabajo(p)) ? catDeTrabajo(p) : catAsumida(p);
        if (hayAvion() && !cabe(p, cat))
            continue; /* ese avión no entra ahí: no cierra nada */
        const n = afectadasDe(p, cat, EST.modelo, salida);
        for (let i = 0; i < n; i++) {
            const a = salida[i];
            if (EST.seleccion.has(a.psn))
                continue;
            const ya = AFECTADAS.get(a.psn);
            if (!ya || (ya.efecto !== 1 /* Efecto.Cerrada */ && a.efecto === 1 /* Efecto.Cerrada */))
                AFECTADAS.set(a.psn, { ...a });
        }
    }
    /* las G: quién queda quieta, y la G4 con la G6 ocupada, que solo sale hacia abajo */
    const ps = (l) => l.map((x) => RED.indice.get(x));
    for (const [con, L] of G_QUIETA)
        if (ps(con).every((p) => EST.seleccion.has(p)))
            for (const d of ps(L))
                if (!EST.seleccion.has(d))
                    SALIDAS.set(d, { der: false, izq: false, por: con.length > 1 ? 'mientras la ' + con.join(' y la ') + ' estén ocupadas' : '' });
    const [g4, g6] = ps(['G4', 'G6']);
    if (EST.seleccion.has(g6) && !EST.seleccion.has(g4)) {
        SALIDAS.set(g4, { der: false, izq: true });
        if (!AFECTADAS.has(g4))
            AFECTADAS.set(g4, { psn: g4, efecto: 4 /* Efecto.Movimiento */, maxCat: 4, origen: g6, regla: RED.rDesde[RED.rDesdeOff[g6]] });
    }
}

"use strict";
/* Interfaz · las siluetas de aeronave, dibujadas una vez y reutilizadas.

   En la versión anterior cada avión era un grupo de elementos SVG dentro del documento:
   137 grupos con sus trazos, textos y círculos, casi 7.000 elementos que el navegador
   tenía que volver a medir y dibujar en cada movimiento.  Aquí cada tipo de avión se
   convierte UNA vez en un Path2D en metros, y dibujarlo es una operación del lienzo. */
let FLOTA;
const SILUETAS = new Map();
function cargarGeometriaFlota(f) { FLOTA = f; }
const avFus = (d) => {
    const L = d.l, hw = d.w || L * 0.052;
    return `M0 ${-L / 2}Q${hw} ${-L * 0.455} ${hw} ${-L * 0.3}L${hw} ${L * 0.16}Q${hw * 0.92} ${L * 0.38} ${hw * 0.22} ${L * 0.49}L${-hw * 0.22} ${L * 0.49}Q${-hw * 0.92} ${L * 0.38} ${-hw} ${L * 0.16}L${-hw} ${-L * 0.3}Q${-hw} ${-L * 0.455} 0 ${-L / 2}Z`;
};
const avAla = (d) => {
    const L = d.l, B = d.b, y0 = d.high ? -L * 0.1 : -L * 0.03;
    const s = (B / 2) * Math.tan(((d.sw || 27) * Math.PI) / 180), c0 = L * 0.23, c1 = L * 0.075;
    return `M0 ${y0}L${B / 2} ${y0 + s}L${B / 2} ${y0 + s + c1}L0 ${y0 + c0}L${-B / 2} ${y0 + s + c1}L${-B / 2} ${y0 + s}Z`;
};
const avEstab = (d) => {
    const L = d.l, B = d.b, tb = B * 0.36, ty = L * 0.39, ts = (tb / 2) * 0.55, tc0 = L * 0.095, tc1 = L * 0.04;
    return `M0 ${ty}L${tb / 2} ${ty + ts}L${tb / 2} ${ty + ts + tc1}L0 ${ty + tc0}L${-tb / 2} ${ty + ts + tc1}L${-tb / 2} ${ty + ts}Z`;
};
const avDeriva = (d) => {
    const L = d.l;
    return `M0 ${L * 0.3}L${L * 0.028} ${L * 0.47}L${-L * 0.028} ${L * 0.47}Z`;
};
function avWinglets(d) {
    const L = d.l, B = d.b, o = [];
    if (d.prop || d.nose)
        return o;
    const y0 = d.high ? -L * 0.1 : -L * 0.03;
    const s = (B / 2) * Math.tan(((d.sw || 27) * Math.PI) / 180), c1 = L * 0.075, t = L * 0.018;
    for (const sg of [1, -1]) {
        const x = (sg * B) / 2, y = y0 + s;
        o.push(`M${x} ${y}L${x - sg * t * 1.2} ${y - L * 0.035}L${x - sg * t * 1.2} ${y + c1 * 0.8}L${x} ${y + c1}Z`);
    }
    return o;
}
function avMotores(d) {
    const L = d.l, B = d.b, o = [];
    if (d.rear) {
        const ex = (d.w || L * 0.052) * 2.2, ey = L * 0.17, el = L * 0.15, ew = L * 0.05;
        o.push([ex, ey, ew, el], [-ex, ey, ew, el]);
    }
    else if (!d.nose) {
        const sw = ((d.sw || 27) * Math.PI) / 180, y0 = d.high ? -L * 0.1 : -L * 0.03;
        for (const k of d.epos || [0.33]) {
            const x = (k * B) / 2, yle = y0 + x * Math.tan(sw);
            const el = d.turbo ? L * 0.2 : L * 0.15, ew = d.turbo ? L * 0.055 : L * 0.065;
            o.push([x, yle - el * 0.45, ew, el], [-x, yle - el * 0.45, ew, el]);
        }
    }
    if (d.rear3)
        o.push([0, L * 0.3, L * 0.06, L * 0.14]);
    return o;
}
function avHelices(d) {
    const L = d.l, B = d.b, o = [];
    if (!d.prop)
        return o;
    if (d.nose) {
        o.push([0, -L * 0.44, B * 0.17, L * 0.04]);
        return o;
    }
    const sw = ((d.sw || 3) * Math.PI) / 180, y0 = d.high ? -L * 0.1 : -L * 0.03;
    for (const k of d.epos || [0.33]) {
        const x = (k * B) / 2, yle = y0 + x * Math.tan(sw);
        o.push([x, yle - L * 0.205, B * 0.145, L * 0.032], [-x, yle - L * 0.205, B * 0.145, L * 0.032]);
    }
    return o;
}
const rectRedondo = (p, x, y, w, h, r) => {
    p.roundRect(x - w / 2, y, w, h, Math.min(r, w / 2, h / 2));
};
/** La silueta de un tipo de avión; si no se conoce, la del tipo más parecido por tamaño. */
function silueta(modelo) {
    const hecha = SILUETAS.get(modelo);
    if (hecha)
        return hecha;
    const d = FLOTA.acft[modelo] || FLOTA.acft['320'];
    const cuerpo = new Path2D();
    cuerpo.addPath(new Path2D(avAla(d)));
    for (const w of avWinglets(d))
        cuerpo.addPath(new Path2D(w));
    cuerpo.addPath(new Path2D(avEstab(d)));
    cuerpo.addPath(new Path2D(avFus(d)));
    cuerpo.addPath(new Path2D(avDeriva(d)));
    const piezas = new Path2D();
    for (const [x, y, w, h] of avMotores(d))
        rectRedondo(piezas, x, y, w, h, w / 2);
    for (const [x, y, w, h] of avHelices(d))
        rectRedondo(piezas, x, y, w, h, h / 2);
    const claro = new Path2D();
    const L = d.l, hw = d.w || L * 0.052;
    claro.addPath(new Path2D(`M0 ${-L * 0.47}Q${hw * 0.8} ${-L * 0.44} ${hw * 0.62} ${-L * 0.37}L${-hw * 0.62} ${-L * 0.37}Q${-hw * 0.8} ${-L * 0.44} 0 ${-L * 0.47}Z`));
    if (!d.nose)
        rectRedondo(claro, 0, -L * 0.33, hw * 0.68, L * 0.52, hw * 0.34);
    const s = { cuerpo, piezas, claro, b: d.b, l: d.l };
    SILUETAS.set(modelo, s);
    return s;
}
/** Qué modelo dibujar en una posición, según lo que se sepa. */
function modeloParaPosicion(p) {
    if (EST.modelo && FLOTA.acft[EST.modelo] && cabe(p, RED.catDeModelo.get(EST.modelo) ?? -1))
        return EST.modelo;
    const cat = EST.cat >= 0 && cabe(p, EST.cat) ? EST.cat : catAsumida(p);
    return MODELO_POR_CAT[cat] || '320';
}
const MODELO_POR_CAT = ['AT7', '320', '752', '788', '744'];
/** Envergadura con la que se dibuja: estandarizada por categoría, o la real del tipo. */
function envergaduraDe(p, modelo) {
    if (EST.tamano === 'real')
        return FLOTA.enverg[modelo] || FLOTA.acft[modelo]?.b || 35;
    const cat = EST.modelo && cabe(p, RED.catDeModelo.get(EST.modelo) ?? -1)
        ? RED.catDeModelo.get(EST.modelo)
        : EST.cat >= 0 && cabe(p, EST.cat) ? EST.cat : catAsumida(p);
    return FLOTA.env_std[CATS[cat]] || 35;
}
const ESTAMPAS = new Map();
/** Tamaños a los que se guarda la estampa; se pega escalada al tamaño exacto. */
const ESCALONES = [12, 18, 26, 38, 54, 76, 108, 152, 214, 300, 430, 600];
const escalonDe = (px) => {
    for (const e of ESCALONES)
        if (px <= e)
            return e;
    return 600;
};
let AVIONES = null;
const MODELOS3D = new Map();
/** La imagen lleva este espacio alrededor del avión, para la sombra. */
const MARGEN3D = 1.1;
function ponerAviones(a) { AVIONES = a; MODELOS3D.clear(); ESTAMPAS.clear(); if (ctx)
    marcarSucio(); }
function modelo3D(modelo) {
    const n = AVIONES ? AVIONES.de[modelo] ?? AVIONES.de['320'] : undefined;
    if (n === undefined)
        return null;
    const ya = MODELOS3D.get(n);
    if (ya !== undefined)
        return ya;
    MODELOS3D.set(n, null);
    const foto = new Image();
    foto.onload = () => {
        /* máscara del avión sin su sombra: sirve para el borde y el tinte de color */
        const m = document.createElement('canvas');
        m.width = foto.naturalWidth;
        m.height = foto.naturalHeight;
        const g = m.getContext('2d');
        g.drawImage(foto, 0, 0);
        const d = g.getImageData(0, 0, m.width, m.height), q = d.data;
        for (let i = 0; i < q.length; i += 4) {
            const luz = Math.max(q[i], q[i + 1], q[i + 2]);
            q[i + 3] = luz > 90 ? Math.max(0, Math.min(255, (q[i + 3] - 120) * 2.4)) : q[i + 3] > 236 ? q[i + 3] : 0;
        }
        g.putImageData(d, 0, 0);
        MODELOS3D.set(n, { foto, mascara: m });
        ESTAMPAS.clear();
        marcarSucio();
    };
    foto.src = 'data:image/webp;base64,' + AVIONES.im[n];
    return null;
}
function estampaDe(modelo, color, marca, escalon) {
    const den = densidadPlena(), clave = modelo + '|' + color + '|' + marca + '|' + escalon + '|' + den;
    const ya = ESTAMPAS.get(clave);
    if (ya)
        return ya;
    if (ESTAMPAS.size > 260)
        ESTAMPAS.clear();
    const s = silueta(modelo), m3 = modelo3D(modelo);
    const largo = Math.max(s.b, s.l) * MARGEN3D, esc = escalon / s.b;
    const borde = marca === 'elegida' ? Math.max(2, Math.min(4.5, escalon * 0.035)) : Math.max(0.8, Math.min(2.6, escalon * 0.018));
    /* el lienzo es cuadrado para poder girarlo sin recortar */
    const lado = Math.ceil(esc * largo + borde * 2 + 2);
    const c = document.createElement('canvas');
    c.width = c.height = Math.ceil(lado * den);
    const g = c.getContext('2d');
    if (m3) {
        const w = esc * largo, x0 = (lado - w) / 2;
        const tenido = document.createElement('canvas');
        tenido.width = c.width;
        tenido.height = c.height;
        const t = tenido.getContext('2d');
        t.setTransform(den, 0, 0, den, 0, 0);
        t.imageSmoothingQuality = 'high';
        t.drawImage(m3.mascara, x0, x0, w, w);
        t.globalCompositeOperation = 'source-in';
        t.fillStyle = color;
        t.fillRect(0, 0, lado, lado);
        g.setTransform(den, 0, 0, den, 0, 0);
        g.imageSmoothingQuality = 'high';
        g.drawImage(m3.foto, x0, x0, w, w); /* con su sombra */
        for (let i = 0; i < 16; i++)
            g.drawImage(tenido, Math.cos(i * Math.PI / 8) * borde, Math.sin(i * Math.PI / 8) * borde, lado, lado);
        g.drawImage(m3.foto, x0, x0, w, w);
        /* de lejos el borde casi no se ve: el tinte sube para que el estado se siga leyendo */
        const lejos = Math.max(0, Math.min(1, (60 - escalon) / 40));
        g.globalCompositeOperation = 'multiply';
        g.globalAlpha = marca === 'suave' ? 0.1 + 0.6 * lejos : marca === 'fuerte' ? 0.62 + 0.3 * lejos : 0.3 + 0.55 * lejos;
        g.drawImage(tenido, 0, 0, lado, lado);
    }
    else {
        g.setTransform(esc * den, 0, 0, esc * den, (lado * den) / 2, (lado * den) / 2);
        g.fillStyle = color;
        g.fill(s.cuerpo);
        g.fill(s.piezas);
        if (escalon >= 38) {
            g.fillStyle = '#ffffff';
            g.globalAlpha = 0.4;
            g.fill(s.claro);
        }
    }
    const e = { lienzo: c, lado };
    ESTAMPAS.set(clave, e);
    return e;
}

"use strict";
/* Interfaz · el mapa, dibujado en un lienzo.

   Un solo elemento en la página en vez de casi 7.000.  Dibujar es recorrer arreglos y
   llamar al lienzo; no hay nada que el navegador tenga que medir, ordenar ni comparar.
   Lo que no se ve no se dibuja, y mientras se arrastra se sueltan los rótulos. */
let lienzo;
let ctx;
let GEO;
let ESQ;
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
function colorDeTema() {
    const cs = getComputedStyle(document.documentElement);
    const v = (n, d) => (cs.getPropertyValue(n).trim() || d);
    const hx = (c) => {
        let h = c.replace('#', '');
        if (h.length === 3)
            h = h.replace(/./g, '$&$&');
        const n = parseInt(h.slice(0, 6), 16);
        return isNaN(n) ? [128, 128, 128] : [n >> 16 & 255, n >> 8 & 255, n & 255];
    };
    const mez = (a, b, t) => {
        const x = hx(a), y = hx(b);
        return 'rgb(' + x.map((q, i) => Math.round(q * t + y[i] * (1 - t))).join(',') + ')';
    };
    COLOR.fondo = v('--m-fondo', '#eef2f6');
    COLOR.zona = v('--m-zona', '#f8fafc');
    COLOR.zonaBorde = v('--m-zona-borde', '#e2e8f0');
    COLOR.edificio = v('--m-edif', '#cbd5e1');
    COLOR.edificioBorde = v('--m-edif-borde', '#94a3b8');
    COLOR.avion = v('--m-con', '#2563eb');
    COLOR.avionRemoto = v('--m-rem', '#7c3aed');
    COLOR.avionCerrado = v('--m-bad', '#dc2626');
    COLOR.avionLimitado = v('--m-warn', '#f59e0b');
    COLOR.avionElegido = v('--m-ok', '#16a34a');
    COLOR.cabe = COLOR.avionElegido;
    COLOR.texto = v('--m-texto', '#0f172a');
    COLOR.textoHalo = v('--m-halo', '#ffffff');
    COLOR.plataforma = mez(v('--m-edif-borde', '#b6c2d1'), COLOR.fondo, 0.7);
    COLOR.plataformaRem = mez(COLOR.avionRemoto, COLOR.fondo, 0.35);
    COLOR.plataformaCarga = mez(COLOR.avionLimitado, COLOR.fondo, 0.35);
}
document.addEventListener('estilo', () => { colorDeTema(); if (ctx)
    marcarSucio(); });
function iniciarLienzo(c, geo, esq) {
    colorDeTema();
    lienzo = c;
    ctx = c.getContext('2d', { alpha: true });
    GEO = geo;
    ESQ = esq;
    aplicarVista();
    ajustarTamano();
}
/* La E15 es un solo puesto con cinco variantes según el avión (E15, E15A…E15D).  En el
   mapa se dibuja UNA, como en la versión original; cuál, depende del avión elegido. */
const E15 = ['E15', 'E15A', 'E15B', 'E15C', 'E15D'];
let E15IDX = [];
let OCULTA = new Uint8Array(0);
function unificarE15() {
    E15IDX = E15.map((id) => RED.indice.get(id) ?? -1).filter((p) => p >= 0);
    if (E15IDX.length < 2)
        return;
    const base = E15IDX[0];
    for (const p of E15IDX) {
        PX[p] = PX[base];
        PY[p] = PY[base];
        PROT[p] = PROT[base];
    }
    marcarE15();
}
/** Deja visible la variante que admite el avión elegido, y esconde las demás. */
function marcarE15() {
    if (OCULTA.length !== RED.n)
        OCULTA = new Uint8Array(RED.n);
    if (E15IDX.length < 2)
        return;
    let elegida = E15IDX[0];
    if (typeof hayAvion === 'function' && hayAvion()) {
        const c = EST.modelo ? RED.catDeModelo.get(EST.modelo) ?? -1 : EST.cat;
        const cabeAqui = E15IDX.filter((p) => cabe(p, c));
        if (cabeAqui.length)
            elegida = cabeAqui[0];
    }
    const sel = E15IDX.find((p) => EST.seleccion.has(p));
    if (sel !== undefined)
        elegida = sel;
    for (const p of E15IDX)
        OCULTA[p] = p === elegida ? 0 : 1;
}
/** Pasa las coordenadas de la vista elegida a los arreglos de dibujo. */
function aplicarVista() {
    const n = RED.n;
    PX = new Float32Array(n);
    PY = new Float32Array(n);
    PROT = new Float32Array(n);
    const real = EST.vista === 'real';
    const fuente = real ? GEO.pos : ESQ.pos;
    for (let p = 0; p < n; p++) {
        const d = fuente[RED.ids[p]];
        if (!d)
            continue;
        PX[p] = d.x;
        PY[p] = d.y;
        PROT[p] = ((d.rot || 0) * Math.PI) / 180;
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
const densidadPlena = () => Math.min(2, window.devicePixelRatio || 1);
const densidadMovil = () => Math.min(1.25, densidadPlena());
function fijarDensidad(moviendoAhora) {
    const d = moviendoAhora ? densidadMovil() : densidadPlena();
    if (Math.abs(d - dpr) < 0.01)
        return;
    dpr = d;
    const w = lienzo.clientWidth, h = lienzo.clientHeight;
    lienzo.width = Math.round(w * dpr);
    lienzo.height = Math.round(h * dpr);
    marcarSucio();
}
function ajustarTamano() {
    dpr = densidadPlena();
    const w = lienzo.clientWidth, h = lienzo.clientHeight;
    if (lienzo.width !== Math.round(w * dpr) || lienzo.height !== Math.round(h * dpr)) {
        lienzo.width = Math.round(w * dpr);
        lienzo.height = Math.round(h * dpr);
    }
    CAM.vw = w;
    CAM.vh = h;
    invalidarFija();
    marcarSucio();
}
/* ---------- cámara ---------- */
const CAM = { cx: 0, cy: 0, k: 0.5, vw: 1, vh: 1, kMin: 0.05, kMax: 4 };
let sucio = true;
let cuadro = 0;
const marcarSucio = () => {
    sucio = true;
    if (!cuadro)
        cuadro = requestAnimationFrame(pintar);
};
const aPantalla = (wx, wy) => [
    (wx - CAM.cx) * CAM.k + CAM.vw / 2,
    (wy - CAM.cy) * CAM.k + CAM.vh / 2,
];
const aMundo = (sx, sy) => [
    CAM.cx + (sx - CAM.vw / 2) / CAM.k,
    CAM.cy + (sy - CAM.vh / 2) / CAM.k,
];
const visible = (v, x, y, r) => x + r >= v.x0 && x - r <= v.x1 && y + r >= v.y0 && y - r <= v.y1;
/* ---------- el cuadro ----------
   Se dibuja todo de una, en un solo lienzo.  Medido con el procesador frenado ocho
   veces, el mapa entero cuesta 2 a 4 ms: no vale la pena guardar capas aparte, y una
   lámina grande flotando le sale más cara al navegador que volver a trazar. */
const invalidarFija = () => { };
function pintar() {
    cuadro = 0;
    if (!sucio)
        return;
    sucio = false;
    const k = CAM.k;
    const v = {
        x0: CAM.cx - CAM.vw / 2 / k, y0: CAM.cy - CAM.vh / 2 / k,
        x1: CAM.cx + CAM.vw / 2 / k, y1: CAM.cy + CAM.vh / 2 / k,
    };
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (EST.vista === 'real' && EST.capas.fondo)
        ctx.clearRect(0, 0, CAM.vw, CAM.vh);
    else {
        ctx.fillStyle = COLOR.fondo;
        ctx.fillRect(0, 0, CAM.vw, CAM.vh);
    }
    ctx.setTransform(k * dpr, 0, 0, k * dpr, (CAM.vw / 2 - CAM.cx * k) * dpr, (CAM.vh / 2 - CAM.cy * k) * dpr);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (EST.vista === 'real') {
        if (EST.capas.plataformas)
            dibujarPlataformas(v);
        if (EST.capas.edificios && !EST.capas.fondo)
            dibujarEdificios(v);
        if (EST.capas.pistas && !EST.capas.fondo)
            dibujarPistas(v);
        dibujarMarcas(v);
    }
    else {
        dibujarZonas(v);
    }
    dibujarEnlaces(v);
    dibujarAviones(v);
    /* mientras se arrastra no se escriben los rótulos: el texto es lo más caro de dibujar */
    if (EST.capas.rotulos && !EST.moviendo)
        dibujarRotulos(v);
    if (!EST.moviendo)
        dibujarSalidas(true);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
function dibujarPlataformas(v) {
    const r = 38 * UPM;
    if (EST.capas.fondo)
        return; /* la foto ya trae el piso */
    ctx.globalAlpha = 0.9;
    for (let p = 0; p < RED.n; p++) {
        if (!visible(v, PX[p], PY[p], r))
            continue;
        ctx.beginPath();
        ctx.arc(PX[p], PY[p], r, 0, 6.2832);
        ctx.fillStyle = RED.esCarga[p] ? COLOR.plataformaCarga
            : RED.esRemota[p] ? COLOR.plataformaRem : COLOR.plataforma;
        ctx.fill();
    }
    ctx.globalAlpha = 1;
}
function dibujarPistas(v) {
    ctx.globalAlpha = EST.capas.fondo ? 0.62 : 1;
    for (const [a, b] of [['14L', '32R'], ['14R', '32L']]) {
        const A = GEO.rw[a], B = GEO.rw[b];
        if (!A || !B)
            continue;
        ctx.beginPath();
        ctx.moveTo(A[0], A[1]);
        ctx.lineTo(B[0], B[1]);
        ctx.strokeStyle = COLOR.pista;
        ctx.lineWidth = 45 * UPM;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(A[0], A[1]);
        ctx.lineTo(B[0], B[1]);
        ctx.strokeStyle = COLOR.pistaEje;
        ctx.lineWidth = 3 / CAM.k * 1.2;
        ctx.setLineDash([60, 50]);
        ctx.stroke();
        ctx.setLineDash([]);
    }
    ctx.globalAlpha = 1;
}
function dibujarEdificios(v) {
    ctx.fillStyle = COLOR.edificio;
    ctx.globalAlpha = EST.capas.fondo ? 0.55 : 0.9;
    for (const b of GEO.blds) {
        const pts = b.pts;
        if (!pts || pts.length < 3)
            continue;
        if (!visible(v, pts[0][0], pts[0][1], 600))
            continue;
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++)
            ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.closePath();
        ctx.fill();
    }
    ctx.globalAlpha = 1;
}
/** Puentes de embarque, siempre recogidos, y puntos de parada pintados (los mismos del mapa grande). */
function dibujarMarcas(v) {
    const k = CAM.k, S = UPM;
    if (k > 0.1) {
        ctx.lineWidth = Math.min(1.2, k * 1.6) / k;
        ctx.strokeStyle = '#4b5560';
        ctx.lineCap = 'butt';
        ctx.fillStyle = '#c3cad1';
        for (const q of PISO.br) {
            ctx.beginPath();
            q.forEach(([x, y], i) => i ? ctx.lineTo(x * S, y * S) : ctx.moveTo(x * S, y * S));
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
        }
        for (const [a, b, c, d] of PISO.pu) {
            if (!visible(v, a * S, b * S, 40 * S))
                continue;
            const l = Math.hypot(c - a, d - b);
            ctx.save();
            ctx.translate(a * S, b * S);
            ctx.rotate(Math.atan2(d - b, c - a));
            ctx.scale(S, S);
            ctx.lineWidth /= S;
            ctx.beginPath();
            ctx.rect(0, -1.55, l, 3.1);
            ctx.fillStyle = '#c3cad1';
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.rect(l - 0.6, -2.1, 4, 4.2);
            ctx.fillStyle = '#e4e8ec';
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(0, 0, 2.3, 0, 6.2832);
            ctx.fillStyle = '#aab3bc';
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }
    }
    if (k > 0.55 && !EST.moviendo) {
        ctx.beginPath();
        for (const id in PISO.ma) {
            const [x, y, h, t] = PISO.ma[id];
            if (!visible(v, x * S, y * S, 60 * S))
                continue;
            const c = Math.cos(h * Math.PI / 180), s = Math.sin(h * Math.PI / 180);
            for (const m of t) {
                const px = x + c * m, py = y + s * m;
                ctx.moveTo((px + s * 2.3) * S, (py - c * 2.3) * S);
                ctx.lineTo((px - s * 2.3) * S, (py + c * 2.3) * S);
            }
        }
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#1c1d1e';
        ctx.lineWidth = 3 / k;
        ctx.stroke();
        ctx.strokeStyle = '#f2b51d';
        ctx.lineWidth = 1.6 / k;
        ctx.stroke();
    }
    ctx.lineCap = 'round';
}
function dibujarZonas(v) {
    ctx.lineWidth = 2 / CAM.k;
    for (const z of ESQ.zonas) {
        ctx.fillStyle = COLOR.zona;
        ctx.strokeStyle = COLOR.zonaBorde;
        ctx.beginPath();
        ctx.roundRect(z.x, z.y, z.w, z.h, 18);
        ctx.fill();
        ctx.stroke();
    }
    ctx.fillStyle = COLOR.edificio;
    for (const b of ESQ.edificios) {
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, b.h, 10);
        ctx.fill();
    }
}
/** Líneas de la posición elegida a cada vecina que cierra o limita. */
function dibujarEnlaces(v) {
    dibujarSalidas();
    if (!AFECTADAS.size)
        return;
    ctx.lineWidth = 5 / CAM.k;
    for (const [psn, a] of AFECTADAS) {
        if (SALIDAS.has(psn))
            continue; /* las G muestran su salida, no una línea hacia la que estorba */
        const ox = PX[a.origen], oy = PY[a.origen], tx = PX[psn], ty = PY[psn];
        if (!visible(v, (ox + tx) / 2, (oy + ty) / 2, Math.abs(ox - tx) / 2 + Math.abs(oy - ty) / 2))
            continue;
        ctx.strokeStyle = a.efecto === 1 /* Efecto.Cerrada */ ? COLOR.avionCerrado : COLOR.avionLimitado;
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
    }
    ctx.globalAlpha = 1;
}
/** La calle entre las dos filas de las G y sus dos salidas, sobre el mapa real (trazado guía: no hay plano público con los ejes). */
const G_DER = [[1728, 920], [1775, 926], [1812, 892], [1850, 862], [1905, 894], [2040, 998]];
const G_EJE = [[1394, 886], [1470, 872], [1550, 897], [1640, 930], [1728, 920]];
const G_IZQ = [[1394, 886], [1372, 930], [1354, 1004], [1308, 996], [1249, 1012], [1200, 1062], [1150, 1110]];
const hayG = () => [...EST.seleccion].some((p) => /^G[2-9]$/.test(RED.ids[p]));
function dibujarSalidas(letras = false) {
    if (EST.vista !== 'real' || !hayG())
        return;
    const linea = (P) => { ctx.beginPath(); P.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke(); };
    const S = [...EST.seleccion].map((p) => RED.ids[p]), V = [...SALIDAS.values()];
    const libreDer = !S.includes('G6') && (!V.length || V.some((q) => q.der)), libreIzq = !S.includes('G4') && (!V.length || V.some((q) => q.izq));
    ctx.lineWidth = Math.max(9, 4 / CAM.k);
    ctx.strokeStyle = COLOR.avionLimitado;
    ctx.globalAlpha = 0.35;
    if (!letras)
        linea(G_EJE);
    ctx.globalAlpha = 0.9;
    for (const [P, si, t] of [[G_DER, libreDer, 'Salida por G6'], [G_IZQ, libreIzq, 'Salida por G4']]) {
        ctx.strokeStyle = si ? COLOR.avionElegido : COLOR.avionCerrado;
        ctx.fillStyle = ctx.strokeStyle;
        if (!letras) {
            ctx.setLineDash(si ? [] : [16, 14]);
            linea(P);
            ctx.setLineDash([]);
        }
        const [x, y] = P[P.length - 1], [a, b] = P[P.length - 2], h = 15 / CAM.k;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(y - b, x - a));
        ctx.beginPath();
        if (si) {
            ctx.moveTo(h, 0);
            ctx.lineTo(-h * 0.6, -h * 0.8);
            ctx.lineTo(-h * 0.6, h * 0.8);
            ctx.closePath();
            ctx.fill();
        }
        else {
            ctx.moveTo(-h / 2, -h / 2);
            ctx.lineTo(h / 2, h / 2);
            ctx.moveTo(h / 2, -h / 2);
            ctx.lineTo(-h / 2, h / 2);
            ctx.stroke();
        }
        ctx.restore();
        if (!letras)
            continue;
        ctx.font = `800 ${13 / CAM.k}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 5 / CAM.k;
        ctx.strokeStyle = COLOR.textoHalo;
        const tx = t + (si ? ' ✓' : ' ✕'), yy = y + 26 / CAM.k, m = CAM.vw / 2 / CAM.k - 62 / CAM.k, xx = Math.max(CAM.cx - m, Math.min(CAM.cx + m, x));
        ctx.strokeText(tx, xx, yy);
        ctx.fillText(tx, xx, yy);
        ctx.lineWidth = Math.max(9, 4 / CAM.k);
    }
    ctx.globalAlpha = 1;
}
function colorDe(p) {
    if (EST.seleccion.has(p))
        return COLOR.avionElegido;
    const a = AFECTADAS.get(p), q = SALIDAS.get(p);
    if (q && !q.der && !q.izq)
        return COLOR.avionCerrado;
    if (a)
        return a.efecto === 1 /* Efecto.Cerrada */ || a.efecto === 5 /* Efecto.CerradaCondicional */ ? COLOR.avionCerrado : COLOR.avionLimitado;
    return RED.esContacto[p] ? COLOR.avion : COLOR.avionRemoto;
}
function dibujarAviones(v) {
    const conAvion = hayAvion();
    const radioMax = 80 * UPM; /* ningún avión pasa de eso: sirve para descartar rápido */
    /* encima van las afectadas y de último la elegida: así ninguna vecina las tapa */
    const orden = [];
    for (let p = 0; p < RED.n; p++)
        if (!AFECTADAS.has(p) && !SALIDAS.has(p) && !EST.seleccion.has(p))
            orden.push(p);
    for (const p of new Set([...SALIDAS.keys(), ...AFECTADAS.keys()]))
        if (!EST.seleccion.has(p))
            orden.push(p);
    orden.push(...EST.seleccion);
    for (const p of orden) {
        if (OCULTA[p])
            continue;
        if (!visible(v, PX[p], PY[p], radioMax))
            continue;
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
        const marca = EST.seleccion.has(p) ? 'elegida' : AFECTADAS.has(p) || color === COLOR.avionCerrado ? 'fuerte' : 'suave';
        const e = estampaDe(modelo, color, marca, escalon);
        const lado = (e.lado / escalon) * b * UPM; /* del escalón al tamaño real del mundo */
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
function dibujarRotulos(v) {
    const px = (CAM.vw < 700 ? 15 : 17) / CAM.k;
    if (px > 120)
        return; /* tan lejos que no se leería */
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
    const orden = [...EST.seleccion, ...AFECTADAS.keys()], ya = new Set(orden), puestosR = [];
    for (let p = 0; p < RED.n; p++)
        if (!ya.has(p))
            orden.push(p);
    for (const p of orden) {
        if (OCULTA[p])
            continue;
        /* el número va justo debajo del avión dibujado, no encima */
        const mod = modeloParaPosicion(p), sil = silueta(mod), env = envergaduraDe(p, mod);
        const alto = Math.max(Math.abs(Math.cos(PROT[p])) * sil.l / sil.b, Math.abs(Math.sin(PROT[p]))) * 0.5 * env;
        const y = PY[p] + Math.max(20, alto) * UPM + px * 0.62;
        if (!visible(v, PX[p], y, 40 * UPM))
            continue;
        const t = E15IDX.includes(p) ? rotuloE15 : RED.ids[p];
        const an = t.length * px * 0.62, al = px * 0.95;
        let choca = false;
        for (let i = 0; i < puestosR.length && !choca; i += 3)
            choca = Math.abs(puestosR[i] - PX[p]) < (puestosR[i + 2] + an) / 2 && Math.abs(puestosR[i + 1] - y) < al;
        if (choca)
            continue;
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
function posicionEn(sx, sy) {
    const [wx, wy] = aMundo(sx, sy);
    let mejor = -1, mejorD = Infinity;
    for (let p = 0; p < RED.n; p++) {
        if (OCULTA[p])
            continue;
        const dx = wx - PX[p], dy = wy - PY[p];
        const d = dx * dx + dy * dy;
        const r = Math.max(26 * UPM, 24 / CAM.k); /* con el mapa lejos, el dedo sigue teniendo dónde tocar */
        if (d < r * r && d < mejorD) {
            mejorD = d;
            mejor = p;
        }
    }
    return mejor;
}

"use strict";
/* Interfaz · gestos: arrastrar, pellizcar, rueda y toque.

   Todo lo que el gesto hace es mover tres números de la cámara y pedir un repintado.
   El repintado ocurre una sola vez por cuadro, aunque el dedo mande 120 eventos. */
const punteros = new Map();
let abajo = null;
let pellizco = null;
let soltarTimer = 0;
/** Velocidad del arrastre (px por ms), para que el mapa siga un poco al soltar. */
let vel = { x: 0, y: 0, t: 0 };
let toque = { x: 0, y: 0, t: 0 };
function impulso() {
    if (performance.now() - vel.t > 60 || Math.hypot(vel.x, vel.y) < 0.25 || matchMedia('(prefers-reduced-motion:reduce)').matches)
        return;
    let ant = performance.now(), x = vel.x, y = vel.y;
    moviendo(true);
    const paso = (a) => {
        const dt = Math.min(40, a - ant);
        ant = a;
        CAM.cx -= (x * dt) / CAM.k;
        CAM.cy -= (y * dt) / CAM.k;
        const f = Math.exp(-dt / 210);
        x *= f;
        y *= f;
        enBordes();
        marcarSucio();
        if (window.__fondoCam)
            window.__fondoCam();
        if (Math.hypot(x, y) > 0.02)
            animacion = requestAnimationFrame(paso);
        else
            moviendo(false);
    };
    animacion = requestAnimationFrame(paso);
}
/** El mapa no se deja perder fuera de la pantalla. */
function enBordes() {
    CAM.cx = Math.max(0, Math.min(MUNDO.w, CAM.cx));
    CAM.cy = Math.max(0, Math.min(MUNDO.h, CAM.cy));
}
function moviendo(on) {
    clearTimeout(soltarTimer);
    if (on) {
        if (!EST.moviendo) {
            EST.moviendo = true;
            fijarDensidad(true);
            marcarSucio();
        }
    }
    else {
        soltarTimer = window.setTimeout(() => {
            EST.moviendo = false;
            fijarDensidad(false);
            marcarSucio();
        }, 80);
    }
}
const limitarK = (k) => Math.max(CAM.kMin, Math.min(CAM.kMax, k));
function zoomEn(f, sx, sy) {
    const [wx, wy] = aMundo(sx, sy);
    CAM.k = limitarK(CAM.k * f);
    CAM.cx = wx - (sx - CAM.vw / 2) / CAM.k;
    CAM.cy = wy - (sy - CAM.vh / 2) / CAM.k;
    moviendo(true);
    marcarSucio();
    moviendo(false);
    if (window.__fondoCam)
        window.__fondoCam();
}
function encuadrar(x0, y0, x1, y1, margen = 60, ms = 420) {
    const w = x1 - x0 + 2 * margen, h = y1 - y0 + 2 * margen;
    const k = limitarK(Math.min(CAM.vw / w, CAM.vh / h));
    irA((x0 + x1) / 2, (y0 + y1) / 2, k, ms);
}
let animacion = 0;
function irA(cx, cy, k, ms = 420) {
    cancelAnimationFrame(animacion);
    if (!isFinite(cx) || !isFinite(cy) || !(k > 0))
        return;
    if (!(ms > 0)) {
        CAM.cx = cx;
        CAM.cy = cy;
        CAM.k = k;
        moviendo(false);
        marcarSucio();
        if (window.__fondoCam)
            window.__fondoCam();
        return;
    }
    const s = { cx: CAM.cx, cy: CAM.cy, k: CAM.k }, t0 = performance.now();
    moviendo(true);
    const paso = (ahora) => {
        const u = Math.max(0, Math.min(1, (ahora - t0) / ms));
        const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        CAM.cx = s.cx + (cx - s.cx) * e;
        CAM.cy = s.cy + (cy - s.cy) * e;
        CAM.k = s.k * Math.pow(k / s.k, e);
        marcarSucio();
        if (window.__fondoCam)
            window.__fondoCam();
        if (u < 1)
            animacion = requestAnimationFrame(paso);
        else
            moviendo(false);
    };
    animacion = requestAnimationFrame(paso);
}
function conectarGestos(el, alTocar) {
    el.addEventListener('pointerdown', (e) => {
        el.setPointerCapture(e.pointerId);
        punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });
        cancelAnimationFrame(animacion);
        vel = { x: 0, y: 0, t: 0 };
        if (punteros.size === 1) {
            abajo = { x: e.clientX, y: e.clientY, psn: posicionEn(e.clientX, e.clientY), movido: false };
        }
        else if (punteros.size === 2) {
            if (abajo)
                abajo.movido = true;
            const [a, b] = [...punteros.values()];
            const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
            const [wx, wy] = aMundo(mx, my);
            pellizco = { d: Math.hypot(a.x - b.x, a.y - b.y), k: CAM.k, wx, wy };
        }
    });
    el.addEventListener('pointermove', (e) => {
        const pr = punteros.get(e.pointerId);
        if (!pr)
            return;
        const dx = e.clientX - pr.x, dy = e.clientY - pr.y;
        pr.x = e.clientX;
        pr.y = e.clientY;
        if (punteros.size === 1 && abajo) {
            if (!abajo.movido && Math.hypot(e.clientX - abajo.x, e.clientY - abajo.y) > 7)
                abajo.movido = true;
            if (!abajo.movido)
                return;
            CAM.cx -= dx / CAM.k;
            CAM.cy -= dy / CAM.k;
            const ah = performance.now(), dt = Math.max(4, ah - (vel.t || ah - 16));
            vel = { x: vel.x * 0.6 + (dx / dt) * 0.4, y: vel.y * 0.6 + (dy / dt) * 0.4, t: ah };
            enBordes();
            moviendo(true);
            marcarSucio();
            if (window.__fondoCam)
                window.__fondoCam();
        }
        else if (punteros.size === 2 && pellizco) {
            const [a, b] = [...punteros.values()];
            const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
            CAM.k = limitarK((pellizco.k * Math.hypot(a.x - b.x, a.y - b.y)) / pellizco.d);
            CAM.cx = pellizco.wx - (mx - CAM.vw / 2) / CAM.k;
            CAM.cy = pellizco.wy - (my - CAM.vh / 2) / CAM.k;
            moviendo(true);
            marcarSucio();
            if (window.__fondoCam)
                window.__fondoCam();
        }
    });
    const fin = (e, cancelado) => {
        if (punteros.size === 1 && abajo && !abajo.movido && !cancelado && abajo.psn >= 0)
            alTocar(abajo.psn);
        else if (punteros.size === 1 && abajo && !abajo.movido && !cancelado) { /* doble toque en un sitio vacío: acercar */
            const ah = performance.now();
            if (ah - toque.t < 320 && Math.hypot(e.clientX - toque.x, e.clientY - toque.y) < 30) {
                const [wx, wy] = aMundo(e.clientX, e.clientY), k2 = limitarK(CAM.k * 1.9);
                irA(wx - (e.clientX - CAM.vw / 2) / k2, wy - (e.clientY - CAM.vh / 2) / k2, k2, 260);
                toque.t = 0;
                punteros.delete(e.pointerId);
                abajo = null;
                return;
            }
            toque = { x: e.clientX, y: e.clientY, t: ah };
        }
        const tira = punteros.size === 1 && !!abajo && abajo.movido && !cancelado && !pellizco;
        punteros.delete(e.pointerId);
        if (punteros.size < 2)
            pellizco = null;
        if (!punteros.size) {
            abajo = null;
            moviendo(false);
            if (tira)
                impulso();
        }
    };
    el.addEventListener('pointerup', (e) => fin(e, false));
    el.addEventListener('pointercancel', (e) => fin(e, true));
    el.addEventListener('wheel', (e) => {
        e.preventDefault();
        zoomEn(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    }, { passive: false });
}

"use strict";
/* Interfaz · la foto aérea del fondo.

   La misma del mapa grande: ortoimagen Bogotá 2025 de IDECA (CC BY 4.0) ya sin aviones, equipos ni puentes extendidos, con los
   puntos de parada a la vista.  No se copia aquí: se lee de la página publicada de ese mapa (carpeta simulacion/piso/).
   Vive fuera del lienzo, en su propia capa, y se mueve con una sola transformación.
   - `n0`  todo el aeropuerto a 2 m por punto
   - `a`   cuadros de 256 m a 25 cm;  `b` cuadros de 64 m a 8 cm, solo plataformas
   - `r`   lo que esa foto no cubre (la zona de mantenimiento G y el borde del mapa): recreado con el mapa abierto y texturas de la misma
           foto (herramientas/zona_g.py); este sí es de aquí, carpeta piso/ de la aplicación
   Arranca APAGADA: esta aplicación responde con el mapa de vectores y no pide nada a la red al abrir. */
let PISO;
let capaFondo;
let encendida = false;
let temporizador = 0;
const LADO = { a: 512, b: 128, r: 512 }, ENCIMA = { a: 2, b: 3, r: 5 };
const hayCuadro = { a: new Set(), b: new Set(), r: new Set() };
const puestos = { a: new Map(), b: new Map(), r: new Map() };
const fallidos = new Map();
let general = null, relleno = null;
let avisoFallo = null;
const baseFoto = () => (/\.github\.io$/.test(location.hostname) ? '' : 'https://bikut4.github.io') +
    '/mapa-psn-el-dorado-ocupacion/simulacion/piso/';
/** En la app instalada van al lado; el archivo suelto los toma de la página publicada. */
const basePropia = () => /^http/.test(location.protocol) && /\/app\//.test(location.pathname) ? './piso/'
    : 'https://bikut4.github.io/restricciones-psn-el-dorado/dist/app/piso/';
const urlCuadro = (n) => n[0] === 'r' ? basePropia() + n + '.webp?v=' + PISO.vr : baseFoto() + n + '.webp?v=' + PISO.v;
function iniciarFondo(el, p) {
    PISO = p;
    capaFondo = el;
    for (const k of ['a', 'b', 'r'])
        for (const [x, y] of p[k])
            hayCuadro[k].add(x + '_' + y);
    window.__fondoCam = () => {
        if (EST.vista !== 'real' || !encendida)
            return;
        capaFondo.style.transform =
            `translate3d(${CAM.vw / 2 - CAM.cx * CAM.k}px,${CAM.vh / 2 - CAM.cy * CAM.k}px,0) scale(${CAM.k})`;
        clearTimeout(temporizador);
        temporizador = window.setTimeout(ponerCuadros, 90);
    };
}
function cuadro_(n, x, y, w, h, z) {
    const i = document.createElement('img');
    i.alt = '';
    i.decoding = 'async';
    i.style.cssText = `position:absolute;z-index:${z};left:${x - 0.1}px;top:${y - 0.1}px;width:${w + 0.2}px;height:${h + 0.2}px`;
    i.src = urlCuadro(n);
    return i;
}
function ponerCuadros() {
    if (EST.vista !== 'real' || !encendida)
        return;
    if (!relleno) {
        relleno = cuadro_('r0', 0, 0, GEO.W, GEO.H, 4);
        relleno.onerror = () => { relleno?.remove(); relleno = null; setTimeout(ponerCuadros, 20000); };
        capaFondo.append(relleno);
    }
    if (!general) {
        general = cuadro_('n0', 512, 0, 11264, 7680, 1);
        general.onerror = () => {
            general?.remove();
            general = null;
            if (avisoFallo)
                avisoFallo('No se pudo traer la foto. El mapa funciona igual sin ella.');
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
function capaCuadros(k, van) {
    const M = puestos[k], L = LADO[k];
    if (!van) {
        for (const i of M.values())
            i.remove();
        M.clear();
        return;
    }
    const cw = CAM.vw / CAM.k / 2 + L * 0.3, ch = CAM.vh / CAM.k / 2 + L * 0.3;
    const x0 = Math.floor((CAM.cx - cw) / L), x1 = Math.floor((CAM.cx + cw) / L);
    const y0 = Math.floor((CAM.cy - ch) / L), y1 = Math.floor((CAM.cy + ch) / L);
    for (const [n, i] of M) {
        const [x, y] = n.split('_').map(Number);
        if (x < x0 - 1 || x > x1 + 1 || y < y0 - 1 || y > y1 + 1) {
            i.remove();
            M.delete(n);
        }
    }
    const faltan = [];
    for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
            const n = x + '_' + y;
            if (hayCuadro[k].has(n) && !M.has(n) && !((fallidos.get(k + n) || 0) > Date.now()))
                faltan.push([n, x, y, Math.hypot((x + 0.5) * L - CAM.cx, (y + 0.5) * L - CAM.cy)]);
        }
    faltan.sort((a, b) => a[3] - b[3]);
    for (const [n, x, y] of faltan) {
        const i = cuadro_(k + n, x * L, y * L, L, L, ENCIMA[k]);
        i.onerror = () => { i.remove(); M.delete(n); fallidos.set(k + n, Date.now() + 6000); setTimeout(ponerCuadros, 6500); }; /* se vuelve a pedir solo */
        capaFondo.append(i);
        M.set(n, i);
    }
}
function encenderFoto(on) {
    encendida = on;
    document.body.classList.toggle('conFoto', on && EST.vista === 'real');
    if (!on)
        return;
    if (window.__fondoCam)
        window.__fondoCam();
    ponerCuadros();
}
/** Baja la vista general y el detalle medio de todo el aeropuerto; en la app instalada quedan guardados. */
async function precargarFoto(avisar) {
    const cola = ['r0', 'n0', ...PISO.r.map(([x, y]) => 'r' + x + '_' + y), ...PISO.a.map(([x, y]) => 'a' + x + '_' + y)], total = cola.length;
    let hechas = 0, malas = 0, sig = 0;
    const obrero = async () => {
        while (sig < total && malas < 8) {
            const n = cola[sig++];
            await new Promise((res) => {
                const i = new Image();
                i.onload = () => res();
                i.onerror = () => { malas++; res(); };
                setTimeout(res, 15000);
                i.src = urlCuadro(n);
            });
            if (++hechas % 3 === 0 || hechas === total)
                avisar(hechas, total);
        }
    };
    await Promise.all(Array.from({ length: 5 }, obrero));
    return malas === 0;
}

"use strict";
/* Interfaz · las restricciones: verlas todas explicadas, y editarlas.

   Las reglas vienen en el archivo; las que el usuario cambia se guardan en este equipo
   (almacenamiento local del navegador) y se pueden exportar a un reglas.json para
   ponerlo en datos/ y que queden para todos.  Cada cambio vuelve a compilar la red:
   son 150 reglas, se compila en menos de un milisegundo. */
const CLAVE_REGLAS = 'restricciones-psn.reglas.v1';
/** Los datos crudos con los que arrancó la aplicación: posiciones, modelos y reglas originales. */
let DATOS_BASE;
/** Las reglas con las que se trabaja ahora (las originales, o las editadas). */
let REGLAS = [];
const claveRegla = (r) => [r.source, r.target, r.condition.trim(), r.effect.trim()].join('|');
const copiaReglas = (l) => l.map((r) => ({ source: r.source, target: r.target, condition: r.condition, effect: r.effect }));
/** Lee las reglas guardadas en el equipo, si las hay, y devuelve los datos para compilar. */
function iniciarReglas(d) {
    DATOS_BASE = d;
    REGLAS = copiaReglas(d.rules);
    try {
        const g = localStorage.getItem(CLAVE_REGLAS);
        if (g) {
            const l = JSON.parse(g);
            if (Array.isArray(l) && l.every(esReglaValida))
                REGLAS = copiaReglas(l);
        }
    }
    catch { /* sin almacenamiento (archivo abierto en modo privado): se usan las del archivo */ }
    return datosActuales();
}
const datosActuales = () => ({ positions: DATOS_BASE.positions, models: DATOS_BASE.models, rules: REGLAS });
function esReglaValida(r) {
    const x = r;
    return !!x && typeof x.source === 'string' && typeof x.target === 'string' &&
        typeof x.condition === 'string' && typeof x.effect === 'string';
}
/** Cuántas reglas difieren de las del archivo: nuevas o cambiadas, y borradas. */
function cambiosReglas() {
    const base = new Map();
    for (const r of DATOS_BASE.rules)
        base.set(claveRegla(r), (base.get(claveRegla(r)) || 0) + 1);
    const claves = new Set();
    let nuevas = 0;
    for (const r of REGLAS) {
        const k = claveRegla(r);
        const c = base.get(k) || 0;
        if (c > 0)
            base.set(k, c - 1);
        else {
            nuevas++;
            claves.add(k);
        }
    }
    let borradas = 0;
    for (const c of base.values())
        borradas += c;
    return { nuevas, borradas, claves };
}
/** Guarda en el equipo y vuelve a compilar todo lo que depende de las reglas. */
function aplicarReglas() {
    const { nuevas, borradas } = cambiosReglas();
    try {
        if (!nuevas && !borradas)
            localStorage.removeItem(CLAVE_REGLAS);
        else
            localStorage.setItem(CLAVE_REGLAS, JSON.stringify(REGLAS));
    }
    catch { /* sin almacenamiento: los cambios valen hasta cerrar la página */ }
    compilarRed(datosActuales());
    afectadasFirma = '';
    recalcular();
    pintarHoja();
    marcarSucio();
    txt('estado', RED.n + ' posiciones · ' + RED.m + ' reglas' + (nuevas || borradas ? ' (editadas)' : ''));
}
/* ---------- describir una regla en español corriente ---------- */
const yLista = (l, conj = 'o') => l.length > 1 ? l.slice(0, -1).join(', ') + ' ' + conj + ' ' + l[l.length - 1] : l[0] || '';
function describirCondicion(cond) {
    const u = cond.toUpperCase().replace(/\s+/g, '');
    if (!u || u === 'ANY')
        return 'con cualquier avión';
    if (u.startsWith('MAX') || u.startsWith('NO'))
        return '(condición «' + cond + '», que la aplicación no tiene en cuenta)';
    const remoto = u.includes('REMOTO');
    const letras = [], grupos = [];
    for (const t of u.replace(/REMOTO/g, '').split(',')) {
        if (!t)
            continue;
        if (/^[BCDEF]$/.test(t))
            letras.push(t);
        else
            grupos.push(t);
    }
    const partes = [];
    if (letras.length)
        partes.push('un avión tamaño ' + yLista(letras));
    if (grupos.length)
        partes.push('un avión del grupo ' + yLista(grupos));
    return 'con ' + (partes.join(', o ') || 'cualquier avión') + (remoto ? ' (en remoto)' : '');
}
function describirEfecto(efe) {
    const e = efe.trim(), E = e.toUpperCase();
    if (E === 'X')
        return 'no se puede usar';
    if (E.startsWith('MOVE:'))
        return 'tiene una restricción de movimiento: ' + e.slice(5).trim();
    const mx = E.match(/^MAX\s*([B-F])/);
    if (mx)
        return 'solo admite hasta tamaño ' + mx[1];
    const no = e.match(/^no\s*(.+)$/i);
    if (no) {
        const l = no[1].replace(/\s+/g, '').split(',').filter(Boolean)
            .map((t) => (GRUPOS.includes(t.toUpperCase()) ? 'el grupo ' + t.toUpperCase() : 'el ' + nomModelo(t.toUpperCase())));
        return 'no admite ' + yLista(l);
    }
    return 'queda con una condición: ' + e;
}
/** «Mientras la 38 esté ocupada con cualquier avión, la 37 no se puede usar.» */
const describirRegla = (r) => 'Mientras la ' + r.source + ' esté ocupada ' + describirCondicion(r.condition) + ', la ' + r.target + ' ' + describirEfecto(r.effect) + '.';
const esCierreTxt = (efe) => efe.trim().toUpperCase() === 'X';
/* ---------- el panel ---------- */
let editando = -2; /* −2 lista; −1 regla nueva; ≥0 índice en REGLAS */
function abrirReglas(filtro = '') {
    abrir('menu', false);
    abrir('avion', false);
    editando = -2;
    $('reglasBuscar').value = filtro;
    pintarReglas();
    abrir('reglas', true);
}
function pintarReglas() {
    const enLista = editando === -2;
    $('reglasLista').hidden = !enLista;
    $('reglasHerramientas').hidden = !enLista;
    $('reglasEditor').hidden = enLista;
    if (!enLista)
        return;
    const { nuevas, borradas, claves } = cambiosReglas();
    txt('reglasCambios', nuevas || borradas
        ? 'Editadas en este equipo: ' + nuevas + (nuevas === 1 ? ' nueva o cambiada' : ' nuevas o cambiadas') +
            ', ' + borradas + (borradas === 1 ? ' borrada.' : ' borradas.')
        : 'Son las reglas del archivo, sin cambios.');
    $('reglasRestaurar').hidden = !(nuevas || borradas);
    const filtro = $('reglasBuscar').value.trim().toUpperCase();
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
            !describirRegla(r).toUpperCase().includes(filtro))
            continue;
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
const TIPOS_EFECTO = [
    ['X', 'No se puede usar'],
    ['MAX', 'Solo admite hasta un tamaño'],
    ['NO', 'No admite ciertos grupos o modelos'],
    ['MOVE', 'Restricción de movimiento (salida o remolque)'],
    ['TXT', 'Otra condición, escrita a mano'],
];
function opcionesPosiciones(sel, valor) {
    sel.replaceChildren();
    const ids = Object.keys(DATOS_BASE.positions).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    for (const id of ids) {
        const o = document.createElement('option');
        o.value = id;
        o.textContent = id;
        sel.append(o);
    }
    sel.value = valor || ids[0];
}
function chipsCondicion(cont, marcadas) {
    cont.replaceChildren();
    const fila = (titulo, lista) => {
        const t = document.createElement('span');
        t.className = 'chipsTitulo';
        t.textContent = titulo;
        cont.append(t);
        for (const x of lista)
            chip(x);
    };
    const chip = (t) => {
        const l = document.createElement('label');
        l.className = 'chipChk';
        l.innerHTML = `<input type="checkbox" value="${esc(t)}"${marcadas.has(t) ? ' checked' : ''}><span>${esc(t)}</span>`;
        cont.append(l);
    };
    fila('Tamaño', [...CATS]);
    /* el grupo B es lo mismo que el tamaño B: no se repite */
    fila('Grupo', GRUPOS.filter((g) => !CATS.includes(g)));
}
function editarRegla(i) {
    editando = i;
    const r = i >= 0 ? REGLAS[i]
        : { source: EST.seleccion.size ? RED.ids[[...EST.seleccion][0]] : '', target: '', condition: 'Any', effect: 'X' };
    txt('editorTitulo', i >= 0 ? 'Cambiar la restricción ' + r.source + ' → ' + r.target : 'Nueva restricción');
    opcionesPosiciones($('edOrigen'), r.source);
    opcionesPosiciones($('edAfectada'), r.target);
    const u = r.condition.toUpperCase().replace(/\s+/g, '');
    const cualquiera = !u || u === 'ANY';
    $('edCualquiera').checked = cualquiera;
    $('edAlgunos').checked = !cualquiera;
    $('edRemoto').checked = u.includes('REMOTO');
    chipsCondicion($('edChips'), new Set(cualquiera ? [] : u.replace(/REMOTO/g, '').split(',').filter(Boolean)));
    const e = r.effect.trim(), E = e.toUpperCase();
    let tipo = 'TXT', extra = e;
    if (E === 'X') {
        tipo = 'X';
        extra = '';
    }
    else if (E.startsWith('MOVE:')) {
        tipo = 'MOVE';
        extra = e.slice(5).trim();
    }
    else if (/^MAX\s*[B-F]/.test(E)) {
        tipo = 'MAX';
        extra = E.replace(/^MAX\s*/, '')[0];
    }
    else if (/^NO\s*/.test(E)) {
        tipo = 'NO';
        extra = e.replace(/^no\s*/i, '');
    }
    const selTipo = $('edEfecto');
    selTipo.replaceChildren(...TIPOS_EFECTO.map(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; }));
    selTipo.value = tipo;
    const selMax = $('edMax');
    selMax.replaceChildren(...CATS.map((c) => { const o = document.createElement('option'); o.value = c; o.textContent = 'Hasta tamaño ' + c; return o; }));
    selMax.value = tipo === 'MAX' ? extra : 'C';
    $('edTexto').value = tipo === 'MAX' || tipo === 'X' ? '' : extra;
    $('edBorrar').hidden = i < 0;
    pintarReglas();
    vistaPreviaRegla();
}
/** Lo que el formulario dice ahora, como regla cruda; o un mensaje si falta algo. */
function reglaDelFormulario() {
    const source = $('edOrigen').value;
    const target = $('edAfectada').value;
    if (!source || !target)
        return 'Elige las dos posiciones.';
    if (source === target)
        return 'La posición que se ocupa y la afectada tienen que ser distintas.';
    let condition = 'Any';
    if ($('edAlgunos').checked) {
        const m = Array.from(document.querySelectorAll('#edChips input:checked')).map((x) => x.value);
        if (!m.length)
            return 'Marca al menos un tamaño o grupo, o elige «con cualquier avión».';
        condition = m.join(',') + ($('edRemoto').checked ? ' remoto' : '');
    }
    const tipo = $('edEfecto').value;
    const texto = $('edTexto').value.trim();
    let effect = 'X';
    if (tipo === 'MAX')
        effect = 'max ' + $('edMax').value;
    else if (tipo === 'NO') {
        if (!texto)
            return 'Escribe qué grupos o modelos no admite (por ejemplo C5, C6).';
        effect = 'No ' + texto;
    }
    else if (tipo === 'MOVE') {
        if (!texto)
            return 'Describe la restricción de movimiento.';
        effect = 'MOVE:' + texto;
    }
    else if (tipo === 'TXT') {
        if (!texto)
            return 'Escribe la condición.';
        effect = texto;
    }
    return { source, target, condition, effect };
}
function vistaPreviaRegla() {
    const tipo = $('edEfecto').value;
    $('edMaxCaja').hidden = tipo !== 'MAX';
    $('edTextoCaja').hidden = !(tipo === 'NO' || tipo === 'MOVE' || tipo === 'TXT');
    txt('edTextoEtiqueta', tipo === 'NO' ? 'Grupos o modelos que no admite (separados por coma)'
        : tipo === 'MOVE' ? 'Cómo queda el movimiento' : 'La condición');
    $('edTexto').placeholder = tipo === 'NO' ? 'C5, C6' : tipo === 'MOVE' ? 'sale hacia la derecha pasando por G6' : '';
    $('edChipsCaja').hidden = !$('edAlgunos').checked;
    const r = reglaDelFormulario();
    const p = $('edVista');
    p.textContent = typeof r === 'string' ? r : describirRegla(r);
    p.classList.toggle('falta', typeof r === 'string');
}
function guardarRegla() {
    const r = reglaDelFormulario();
    if (typeof r === 'string') {
        avisar(r);
        return;
    }
    const repetida = REGLAS.findIndex((x, i) => i !== editando && claveRegla(x) === claveRegla(r));
    if (repetida >= 0) {
        avisar('Esa restricción ya existe.');
        return;
    }
    if (editando >= 0)
        REGLAS[editando] = r;
    else
        REGLAS.push(r);
    editando = -2;
    aplicarReglas();
    pintarReglas();
    avisar('Restricción guardada: ' + describirRegla(r));
}
function borrarRegla() {
    if (editando < 0)
        return;
    const r = REGLAS[editando];
    const b = $('edBorrar');
    /* se pide un segundo toque en vez de un cuadro de confirmación del navegador */
    if (b.dataset.seguro !== '1') {
        b.dataset.seguro = '1';
        b.textContent = 'Toca otra vez para borrarla';
        setTimeout(() => { b.dataset.seguro = ''; b.textContent = 'Borrar'; }, 3000);
        return;
    }
    b.dataset.seguro = '';
    b.textContent = 'Borrar';
    REGLAS.splice(editando, 1);
    editando = -2;
    aplicarReglas();
    pintarReglas();
    avisar('Restricción borrada: ' + r.source + ' → ' + r.target + '.');
}
function restaurarReglas() {
    const b = $('reglasRestaurar');
    if (b.dataset.seguro !== '1') {
        b.dataset.seguro = '1';
        b.textContent = 'Toca otra vez: se pierden los cambios';
        setTimeout(() => { b.dataset.seguro = ''; b.textContent = '↺ Volver a las del archivo'; }, 3000);
        return;
    }
    b.dataset.seguro = '';
    b.textContent = '↺ Volver a las del archivo';
    REGLAS = copiaReglas(DATOS_BASE.rules);
    aplicarReglas();
    pintarReglas();
    avisar('Se volvió a las restricciones del archivo.');
}
/** Baja un reglas.json completo, listo para reemplazar datos/reglas.json. */
function exportarReglas() {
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
function importarReglas(archivo) {
    archivo.text().then((t) => {
        const j = JSON.parse(t);
        const l = Array.isArray(j) ? j : j && j.rules;
        if (!Array.isArray(l) || !l.every(esReglaValida))
            throw new Error('formato');
        const desconocidas = l.filter((r) => !DATOS_BASE.positions[r.source] || !DATOS_BASE.positions[r.target]).length;
        REGLAS = copiaReglas(l);
        aplicarReglas();
        pintarReglas();
        avisar('Se cargaron ' + l.length + ' restricciones' +
            (desconocidas ? '; ' + desconocidas + ' nombran posiciones que no existen y no se aplican.' : '.'));
    }).catch(() => avisar('Ese archivo no parece un reglas.json: no se cambió nada.'));
}
function conectarReglas() {
    $('miReglas').onclick = () => abrirReglas();
    $('hojaReglas').onclick = () => {
        const e = [...EST.seleccion];
        abrirReglas(e.length === 1 ? RED.ids[e[0]] : '');
    };
    $('cerrarReglas').onclick = () => abrir('reglas', false);
    $('reglasBuscar').oninput = pintarReglas;
    $('reglasNueva').onclick = () => editarRegla(-1);
    $('reglasExportar').onclick = exportarReglas;
    $('reglasImportar').onclick = () => $('reglasArchivo').click();
    $('reglasArchivo').onchange = (e) => {
        const f = e.target.files?.[0];
        if (f)
            importarReglas(f);
        e.target.value = '';
    };
    $('reglasRestaurar').onclick = restaurarReglas;
    $('edGuardar').onclick = guardarRegla;
    $('edCancelar').onclick = () => { editando = -2; pintarReglas(); };
    $('edBorrar').onclick = borrarRegla;
    for (const id of ['edOrigen', 'edAfectada', 'edEfecto', 'edMax', 'edTexto', 'edCualquiera', 'edAlgunos', 'edRemoto'])
        $(id).addEventListener('input', vistaPreviaRegla);
    $('edChips').addEventListener('change', vistaPreviaRegla);
}

"use strict";
/* Interfaz · el armado de la aplicación de restricciones. */
const $ = (id) => document.getElementById(id);
const oculto = (id) => $(id).hidden === true;
const txt = (id, s) => { const e = document.getElementById(id); if (e)
    e.textContent = s; };
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/* ---------- pantalla de carga ---------- */
let bajando = false;
function paso(texto, pct, detalle = '') {
    txt('cargaPaso', texto);
    txt('cargaDetalle', detalle);
    const r = document.getElementById('cargaRelleno');
    if (r)
        r.style.width = Math.max(0, Math.min(100, pct)) + '%';
}
const respirar = () => new Promise((r) => requestAnimationFrame(() => r()));
async function arrancar(p) {
    const t0 = performance.now();
    paso('Preparando las posiciones y las reglas…', 6);
    await respirar();
    compilarRed(iniciarReglas(p.reglas));
    for (const id in p.reglas.positions)
        FISICO[id] = p.reglas.positions[id].physical || '';
    cargarGeometriaFlota(p.flota);
    paso('Dibujando las aeronaves…', 14);
    await respirar();
    for (const modelo in p.flota.acft)
        silueta(modelo);
    paso('Armando el mapa…', 22);
    await respirar();
    iniciarLienzo($('lienzo'), p.geo, p.esquema);
    iniciarFondo($('fondoCapa'), p.piso);
    conectarGestos($('lienzo'), tocarMapa);
    window.addEventListener('resize', () => { ajustarTamano(); if (window.__fondoCam)
        window.__fondoCam(); });
    conectarInterfaz();
    vistaInicial();
    if (window.__fondoCam)
        window.__fondoCam();
    if (p.aviones)
        ponerAviones(p.aviones);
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
function avisar(m) {
    const e = $('aviso');
    e.textContent = m;
    e.hidden = false;
    requestAnimationFrame(() => e.classList.add('ver'));
    clearTimeout(relojAviso);
    relojAviso = window.setTimeout(() => {
        e.classList.remove('ver');
        setTimeout(() => { if (!e.classList.contains('ver'))
            e.hidden = true; }, 220);
    }, 4000);
}
/**
 * Si la posición que se va a sumar ya está restringida por las elegidas, devuelve el
 * motivo para avisarlo; si se puede usar igual, devuelve null.
 */
function motivoBloqueo(psn) {
    const a = AFECTADAS.get(psn);
    if (!a)
        return null;
    const yo = RED.ids[psn];
    const otra = RED.ids[a.origen] + (E15IDX.includes(psn) && E15IDX.includes(a.origen) ? ' (es el mismo puesto E15)' : '');
    if (esCierre(a.efecto))
        return 'La ' + yo + ' está restringida: no se puede usar mientras la ' + otra + ' esté en uso.';
    if (a.efecto === 4 /* Efecto.Movimiento */ && SALIDAS.has(psn))
        return SALIDAS.get(psn).der || SALIDAS.get(psn).izq ? null : 'La ' + yo + ' no se puede mover ni remolcar con lo que ya elegiste.';
    if (a.efecto === 4 /* Efecto.Movimiento */)
        return 'La ' + yo + ' está restringida: con la ' + otra + ' en uso no se puede sacar ni meter el avión.';
    if (a.efecto === 2 /* Efecto.Limitada */ && a.maxCat < 4 && hayAvion() && EST.cat > a.maxCat)
        return 'La ' + yo + ' está restringida: con la ' + otra + ' en uso solo admite hasta tamaño ' + CATS[a.maxCat] +
            ', y ' + (EST.modelo ? 'el ' + nomModelo(EST.modelo) + ' es' : 'buscas') + ' tamaño ' + CATS[EST.cat] + '.';
    return null;
}
function tocarPosicion(psn) {
    if (EST.seleccion.has(psn))
        EST.seleccion.delete(psn);
    else {
        /* de a una, salvo que el usuario haya pedido varias en el menú */
        if (!EST.multiple)
            EST.seleccion.clear();
        else {
            /* sumando a lo ya elegido: no se deja elegir una que quedó restringida */
            const motivo = motivoBloqueo(psn);
            if (motivo) {
                avisar(motivo);
                return;
            }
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
const FISICO = {};
/** «Max Span: 70 m, Max lenght: 30 m» → «envergadura hasta 70 m, largo hasta 30 m». */
function fisicoEnEspanol(t) {
    if (!t || t === 'N/A')
        return '';
    return t.split(',').map((parte) => {
        const m = parte.trim().match(/^(max|min)\s*(span|leng?ht?|length)\s*:\s*(.+)$/i);
        if (!m)
            return parte.trim();
        const que = /span/i.test(m[2]) ? 'envergadura' : 'largo';
        const valor = m[3].replace(/(\d)\s*m$/i, '$1 m');
        return que + (m[1].toLowerCase() === 'max' ? ' hasta ' : ' de más de ') + valor;
    }).join(', ');
}
/** ¿Hay alguna regla entre estas dos posiciones, en cualquier sentido? */
function seEstorban(a, b) {
    for (const q of quienAfectaA(a))
        if (q.origen === b)
            return true;
    for (const q of quienAfectaA(b))
        if (q.origen === a)
            return true;
    return false;
}
/** Las otras variantes de la E15 cuando la elegida es una de ellas. */
const hermanasE15 = (p) => (E15IDX.includes(p) ? E15IDX.filter((q) => q !== p) : []);
function abrirE15() {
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
        if (EST.seleccion.has(p))
            nota = 'elegida · toca para quitarla';
        else if (c >= 0)
            nota = cabe(p, c) ? '✓ ' + nom + ' cabe aquí' : '✕ ' + nom + ' no cabe aquí';
        const b = document.createElement('button');
        b.className = 'avionItem e15Item' + (EST.seleccion.has(p) ? ' on' : '') + (c >= 0 && !cabe(p, c) ? ' noCabe' : '');
        b.innerHTML = `<b>${esc(id)}</b><span>${esc(rango + (fis ? ' · ' + fis : ''))}</span>` +
            (nota ? `<small>${esc(nota)}</small>` : '');
        b.onclick = () => { abrir('e15', false); tocarPosicion(p); };
        lista.append(b);
    }
    /* las que no se estorban entre sí se pueden ocupar a la vez */
    const juntas = [];
    for (let i = 0; i < E15IDX.length; i++)
        for (let j = i + 1; j < E15IDX.length; j++)
            if (!seEstorban(E15IDX[i], E15IDX[j]))
                juntas.push(RED.ids[E15IDX[i]] + ' y ' + RED.ids[E15IDX[j]]);
    txt('e15Nota', 'Es un solo puesto: al ocupar una variante, las demás no se pueden usar' +
        (juntas.length ? ', salvo ' + juntas.join(', ') + ', que se pueden ocupar a la vez.' : '.'));
    abrir('e15', true);
}
/** Lo que pasa al tocar el mapa: la E15 pregunta primero cuál de sus variantes. */
function tocarMapa(psn) {
    if (!oculto('e15'))
        abrir('e15', false);
    if (E15IDX.includes(psn)) {
        abrirE15();
        return;
    }
    tocarPosicion(psn);
}
function tras() {
    recalcular();
    pintarHoja();
    marcarSucio();
}
function limpiarSeleccion() {
    EST.seleccion.clear();
    tras();
}
/* ---------- celular ----------
   Sectores para saltar de una parte a otra con un toque, la hoja que se sube y se baja con el dedo, y el mapa que se acomoda en
   el espacio que la hoja deja libre. */
const PREF = 'psn_estudio_';
function guardaPref(k, v) { try {
    localStorage.setItem(PREF + k, v);
}
catch { /* sin permiso: no se recuerda */ } }
function leePref(k) { try {
    return localStorage.getItem(PREF + k) || '';
}
catch {
    return '';
} }
const SECTORES = [
    { k: 'todo', t: 'Todo', z: [] },
    { k: 'norte', t: '11 a 24', z: ['norte'] }, { k: 'espin1', t: '26 a 42', z: [] }, { k: 'espin2', t: '43 a 61', z: [] },
    { k: 'rem_norte', t: '62 a 68', z: ['rem_norte'] }, { k: 'sur', t: '71 a 89', z: ['sur'] }, { k: 'rem_sur', t: '101 a 107', z: ['rem_sur'] },
    { k: 't2', t: 'T2 · F', z: ['t2'] }, { k: 'carga', t: 'Carga · E', z: ['carga'] }, { k: 'manto', t: 'Mantenimiento · G', z: ['manto', 'recinto'] },
];
let sectorActual = 'todo';
const RANGO = { norte: [11, 24], espin1: [26, 42], espin2: [43, 61], rem_norte: [62, 68], sur: [71, 89], rem_sur: [101, 107] };
function delSector(k) {
    const out = [];
    for (let p = 0; p < RED.n; p++) {
        const id = RED.ids[p], n = /^\d+$/.test(id) ? +id : 0, r = RANGO[k];
        if (k === 'todo' || (r && n >= r[0] && n <= r[1]) || (k === 't2' && id[0] === 'F') || (k === 'carga' && id[0] === 'E') || (k === 'manto' && id[0] === 'G'))
            out.push(p);
    }
    return out;
}
const enTelefono = () => CAM.vw < 700 || CAM.vh <= 500;
/** Lo que queda libre del mapa entre la barra de arriba y la hoja. */
function libre() {
    const l = { x0: 0, y0: 0, x1: CAM.vw, y1: CAM.vh };
    const s = $('sectores').getBoundingClientRect(), b = document.querySelector('.barra').getBoundingClientRect();
    const col = s.height > s.width; /* en computador los sectores van en columna, a la izquierda */
    l.y0 = Math.max(b.bottom, s.height && !col ? s.bottom : 0) + 4;
    if (col)
        l.x0 = s.right;
    const h = $('hoja');
    if (!h.hidden) {
        const r = h.getBoundingClientRect();
        if (r.width < CAM.vw * 0.75)
            l.x0 = r.right;
        else if (r.width >= CAM.vw * 0.75)
            l.y1 = Math.max(l.y0 + 120, CAM.vh - r.height);
    }
    return l;
}
function encuadrarPsn(ps, margen, kTope, ms) {
    if (!ps.length)
        return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of ps) {
        x0 = Math.min(x0, PX[p]);
        x1 = Math.max(x1, PX[p]);
        y0 = Math.min(y0, PY[p]);
        y1 = Math.max(y1, PY[p]);
    }
    if (EST.vista === 'real' && hayG() && ps.some((p) => EST.seleccion.has(p))) {
        x0 = Math.min(x0, 1190);
        x1 = Math.max(x1, 2000);
        y1 = Math.max(y1, 1090);
    } /* que se vean las dos salidas */
    const m = margen * UPM, l = libre();
    const k = limitarK(Math.min(kTope, (l.x1 - l.x0 - 12) / (x1 - x0 + 2 * m), (l.y1 - l.y0 - 12) / (y1 - y0 + 2 * m)));
    irA((x0 + x1) / 2 + (CAM.vw / 2 - (l.x0 + l.x1) / 2) / k, (y0 + y1) / 2 + (CAM.vh / 2 - (l.y0 + l.y1) / 2) / k, k, ms);
}
function irSector(k, ms = 380) {
    marcarSector(k, ms);
    encuadrarPsn(delSector(k), k === 'todo' ? 45 : 42, 3, ms);
}
function marcarSector(k, ms) {
    sectorActual = k;
    guardaPref('sector', k);
    document.querySelectorAll('#sectores [data-s]').forEach((b) => {
        const on = b.dataset.s === k;
        b.classList.toggle('on', on);
        if (on) {
            const c = $('sectores');
            c.scrollTo({ left: b.offsetLeft - c.clientWidth / 2 + b.offsetWidth / 2, behavior: ms ? 'smooth' : 'auto' });
        }
    });
}
/** Que se vean la elegida y las que cierra.  Si ya se ven bien y no es un teléfono, el mapa no se mueve. */
function enfocar(siempre, ms = 420) {
    if (!EST.seleccion.size || (!siempre && !enTelefono()))
        return;
    if (EST.seleccion.size === 1) {
        const p = [...EST.seleccion][0], s = SECTORES.find((x) => x.k !== 'todo' && delSector(x.k).includes(p));
        if (s)
            marcarSector(s.k, ms);
    }
    requestAnimationFrame(() => encuadrarPsn([...EST.seleccion, ...AFECTADAS.keys()], 48, Math.max(EST.vista === 'real' ? 0.75 : 1.15, Math.min(CAM.k, 2)), ms));
}
function vistaInicial() {
    const s = leePref('sector');
    irSector(SECTORES.some((x) => x.k === s) ? s : enTelefono() && CAM.vh > CAM.vw ? 'norte' : 'todo', 0);
}
function vistaEnBoton() {
    const real = EST.vista === 'real';
    $('btnVista').textContent = real ? '🛰' : '▦';
    $('chVista').textContent = real ? '▦ Esquema' : '🛰 Real';
}
let irDeBusqueda = () => { };
function sugerir(q) {
    const c = $('sugeridas'), t = q.trim().toUpperCase();
    c.replaceChildren();
    const L = t ? RED.ids.filter((id) => id.startsWith(t) && !/^E15[A-D]/.test(id)).sort((a, b) => RED.rank[RED.indice.get(a)] - RED.rank[RED.indice.get(b)]).slice(0, 14) : [];
    c.hidden = !t;
    if (t && !L.length)
        c.textContent = 'No hay una posición que empiece por ' + t;
    for (const id of L) {
        const b = document.createElement('button');
        b.textContent = id;
        b.onpointerdown = (e) => { e.preventDefault(); };
        b.onclick = () => irDeBusqueda(id);
        c.append(b);
    }
}
/** Alto de la hoja: baja (solo el resumen), media o alta. */
let hojaAlto = 'media';
function hojaEn(a) {
    hojaAlto = a;
    const h = $('hoja');
    h.classList.toggle('baja', a === 'baja');
    h.classList.toggle('alta', a === 'alta');
    document.body.classList.toggle('hojaAlta', a === 'alta');
    if (a === 'baja')
        h.scrollTop = 0;
}
/** Los tamaños que admite la elegida, para cambiar el avión sin salir de la hoja. */
function pintarTamanos() {
    const c = $('hojaTam');
    c.replaceChildren();
    if (EST.seleccion.size !== 1) {
        c.hidden = true;
        return;
    }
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
function conectarCelular() {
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
    if (leePref('foto')) {
        EST.capas.fondo = true;
        document.querySelector('[data-capa=fondo]').checked = true;
        encenderFoto(true);
    }
    /* la hoja sigue al dedo desde su cabecera */
    const h = $('hoja'), cab = $('hojaAgarre');
    let y0 = -1, alto0 = 0, alto = 0, t0 = 0;
    const orden = ['baja', 'media', 'alta'];
    const mover = (d) => { hojaEn(orden[Math.max(0, Math.min(2, orden.indexOf(hojaAlto) + d))]); if (hojaAlto !== 'alta')
        enfocar(false); };
    cab.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button'))
            return;
        y0 = e.clientY;
        alto0 = alto = h.offsetHeight;
        t0 = performance.now();
        cab.setPointerCapture(e.pointerId);
        h.classList.add('arrastra');
    });
    cab.addEventListener('pointermove', (e) => {
        if (y0 < 0 || !enTelefono() || CAM.vw > CAM.vh)
            return;
        alto = Math.max(70, Math.min(CAM.vh * 0.88, alto0 + y0 - e.clientY));
        h.style.height = alto + 'px';
        h.style.maxHeight = 'none';
    });
    const fin = (e) => {
        if (y0 < 0)
            return;
        const d = y0 - e.clientY, rapido = performance.now() - t0 < 260;
        y0 = -1;
        h.classList.remove('arrastra');
        h.style.height = '';
        h.style.maxHeight = '';
        if (Math.abs(d) < 6) {
            mover(hojaAlto === 'alta' ? -1 : 1);
            return;
        }
        if (d < -70 && hojaAlto === 'baja') {
            limpiarSeleccion();
            return;
        }
        const n = Math.abs(d) > CAM.vh * 0.38 ? 2 : Math.abs(d) > (rapido ? 24 : 50) ? 1 : 0;
        mover(d > 0 ? n : -n);
    };
    cab.addEventListener('pointerup', fin);
    cab.addEventListener('pointercancel', fin);
}
const TIPO_PUESTO = ['Puesto con puente', 'Puesto remoto', 'Puesto de carga', 'Puesto de mantenimiento', 'Recinto'];
/** «con cualquier avión», «con un avión tamaño D», «con un avión del grupo C5 o C6». */
function fraseCondicion(k) {
    if (RED.rAny[k])
        return 'con cualquier avión';
    const letras = [];
    for (let c = 0; c < 5; c++)
        if (RED.rCatCond[k] & (1 << c))
            letras.push(CATS[c]);
    const grupos = [];
    for (let i = 0; i < GRUPOS.length; i++)
        if (RED.rGrpCond[k] & (1 << i))
            grupos.push(GRUPOS[i]);
    const partes = [];
    if (letras.length)
        partes.push('un avión tamaño ' + letras.join(' o '));
    if (grupos.length)
        partes.push('un avión del grupo ' + grupos.join(' o '));
    return partes.length ? 'con ' + partes.join(', o ') : 'con cualquier avión';
}
/** Qué le pasa a la posición afectada, dicho de frente. */
function fraseEfecto(efecto, maxCat, k) {
    switch (efecto) {
        case 1 /* Efecto.Cerrada */: return 'no se puede usar';
        case 5 /* Efecto.CerradaCondicional */: return 'puede quedar sin uso, depende del modelo exacto';
        case 3 /* Efecto.SinModelos */: return 'no admite ciertos modelos';
        case 4 /* Efecto.Movimiento */: return 'no se puede sacar o meter el avión';
        default:
            return maxCat < 4 ? 'solo admite hasta tamaño ' + CATS[maxCat]
                : 'queda con una condición: ' + RED.rEfeTxt[k];
    }
}
const esCierre = (e) => e === 1 /* Efecto.Cerrada */ || e === 5 /* Efecto.CerradaCondicional */;
/** Las afectadas, primero las que no se pueden usar y luego en el orden de la plataforma. */
const filasOrdenadas = () => [...AFECTADAS.entries()].sort((a, b) => (esCierre(a[1].efecto) ? 0 : 1) - (esCierre(b[1].efecto) ? 0 : 1) || RED.rank[a[0]] - RED.rank[b[0]]);
function pintarHoja() {
    const hoja = $('hoja');
    document.body.classList.toggle('conHoja', EST.seleccion.size > 0);
    if (!EST.seleccion.size) {
        hoja.hidden = true;
        hojaEn('media');
        return;
    }
    if (hoja.hidden)
        hoja.scrollTop = 0;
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
        if (RED.puerta[p] && RED.tipo[p] === 0)
            partes.push('puerta ' + RED.puerta[p]);
        if (hayAvion()) {
            const nom = EST.modelo ? 'el ' + nomModelo(EST.modelo) : 'un avión tamaño ' + CATS[EST.cat];
            partes.push(CABEN.has(p) ? '✓ ' + nom + ' cabe aquí' : '✕ ' + nom + ' no cabe aquí');
        }
        ficha.textContent = partes.join(' · ');
        ficha.hidden = false;
    }
    else {
        ficha.hidden = true;
    }
    /* las otras variantes de la E15 elegida van en la lista como cualquier otra posición;
       aquí se dicen todas juntas para que se vea de un vistazo qué queda del puesto */
    const hermanas = new Set();
    for (const p of elegidas)
        for (const q of hermanasE15(p))
            if (!EST.seleccion.has(q))
                hermanas.add(q);
    let cerradas = 0, limitadas = 0;
    for (const [, a] of AFECTADAS)
        esCierre(a.efecto) ? cerradas++ : limitadas++;
    const e15Txt = () => {
        const sinUso = [...hermanas].filter((q) => AFECTADAS.has(q)).map((q) => RED.ids[q]);
        const libres = [...hermanas].filter((q) => !AFECTADAS.has(q)).map((q) => RED.ids[q]);
        const y = (l) => l.length > 1 ? l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1] : l[0];
        const partes = [];
        if (sinUso.length)
            partes.push('De la E15 no se pueden usar ' + y(sinUso) + ' (es el mismo puesto)');
        if (libres.length)
            partes.push((libres.length === 1 ? 'la ' + libres[0] + ' sí se puede ocupar' : y(libres) + ' sí se pueden ocupar') + ' a la vez');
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
    for (const [psn, a] of filasOrdenadas())
        lista.append(fila(a.origen, psn, a.efecto, a.maxCat, a.regla, false));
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
        for (const q of quien)
            inv.append(fila(q.origen, elegidas[0], q.efecto, q.maxCat, q.regla, true));
    }
    else
        txt('hojaInversoTitulo', '');
    txt('hojaReglas', elegidas.length === 1 ? '📋 Ver y editar las restricciones de la ' + RED.ids[elegidas[0]] : '📋 Ver y editar las restricciones');
}
/**
 * Una fila de la lista.  `desde` es la posición que causa la restricción y `hacia` la
 * que la sufre; la frase se arma mirando desde donde está parado el usuario.
 */
function fila(desde, hacia, efecto, maxCat, regla, inverso) {
    const b = document.createElement('button');
    b.className = 'fila ' + (esCierre(efecto) ? 'cerrada' : 'limitada');
    const otra = inverso ? desde : hacia; /* la que se muestra en negrilla */
    const efe = RED.rEfeTxt[regla];
    let dice, porque;
    if (efe.toUpperCase().startsWith('MOVE:')) {
        const q = (inverso ? null : SALIDAS.get(hacia)) || salidaDe(regla);
        dice = inverso ? 'le tapa la salida ' + (q.der ? 'de abajo, por la G4' : 'de la derecha, por la G6') : fraseSalida(q);
        porque = inverso ? 'mientras esté ocupada, la ' + RED.ids[hacia] + ' ' + fraseSalida(q)
            : q.por ? q.por : 'mientras la ' + RED.ids[desde] + ' esté ocupada';
        if (!q.der && !q.izq)
            b.className = 'fila cerrada';
    }
    else if (inverso) {
        /* parado en la posición afectada: qué le hace la otra */
        dice = esCierre(efecto) ? 'deja sin uso la ' + RED.ids[hacia]
            : efecto === 2 /* Efecto.Limitada */ && maxCat < 4 ? 'limita la ' + RED.ids[hacia] + ' a tamaño ' + CATS[maxCat]
                : 'afecta la ' + RED.ids[hacia];
        porque = 'cuando la ' + RED.ids[desde] + ' se ocupa ' + fraseCondicion(regla);
    }
    else {
        /* parado en la que se va a ocupar: qué le hace a la otra */
        dice = fraseEfecto(efecto, maxCat, regla);
        porque = 'mientras la ' + RED.ids[desde] + ' esté ocupada ' + fraseCondicion(regla);
    }
    if (E15IDX.includes(desde) && E15IDX.includes(hacia))
        porque = 'es el mismo puesto E15: ' + porque;
    b.innerHTML = `<b>${esc(RED.ids[otra])}</b><span>${esc(dice)}</span><small>${esc(porque)}</small>`;
    b.onclick = () => {
        hojaEn('media');
        const l = libre(), k = Math.max(CAM.k, EST.vista === 'real' ? 0.6 : 0.9);
        irA(PX[otra] + (CAM.vw / 2 - (l.x0 + l.x1) / 2) / k, PY[otra] + (CAM.vh / 2 - (l.y0 + l.y1) / 2) / k, k, 420);
    };
    return b;
}
/* ---------- avión elegido ---------- */
/* Los que más se ven en El Dorado, en ese orden: la familia A320 y los 737 de pasajeros,
   los 787, el ATR, y los de largo alcance y carga que operan a diario. */
const COMUNES = ['320', '32N', '319', '321', '32Q', '73H', '7M8', '7M9', '788', '789', 'AT7',
    '76Y', '33X', '332', '333', '359', '77W', '77F', '74Y', '74N', 'E90'];
/** Nombre corriente del modelo, para que se reconozca sin saberse el código. */
const NOMBRE_MODELO = {
    '320': 'A320', '32N': 'A320neo', '319': 'A319', '321': 'A321', '32Q': 'A321neo',
    '73H': '737-800', '7M8': '737 MAX 8', '7M9': '737 MAX 9', '788': '787-8', '789': '787-9',
    'AT7': 'ATR 72', '76Y': '767-300F', '33X': 'A330-200F', '332': 'A330-200', '333': 'A330-300',
    '359': 'A350-900', '77W': '777-300ER', '77F': '777F', '74Y': '747-400F', '74N': '747-8F', 'E90': 'E190',
};
const nomModelo = (m) => NOMBRE_MODELO[m] || FLOTA.nombres?.[m] || m;
/** Primero los comunes; después todos los demás, por categoría y código. */
function listaModelos() {
    const hay = new Set(RED.catDeModelo.keys());
    const comunes = COMUNES.filter((m) => hay.has(m));
    const resto = [...hay].filter((m) => !comunes.includes(m)).sort((a, b) => (RED.catDeModelo.get(a) - RED.catDeModelo.get(b)) || a.localeCompare(b));
    return { comunes, resto };
}
function pintarAvion() {
    const cont = $('avionLista');
    cont.replaceChildren();
    const filtro = $('avionBuscar').value.trim().toUpperCase();
    const pasa = (m) => !filtro || m.includes(filtro) ||
        nomModelo(m).toUpperCase().replace(/[\s-]/g, '').includes(filtro.replace(/[\s-]/g, ''));
    const { comunes, resto } = listaModelos();
    const grupo = (titulo, lista) => {
        const vis = lista.filter(pasa);
        if (!vis.length)
            return;
        const t = document.createElement('div');
        t.className = 'menuTitulo avionGrupo';
        t.textContent = titulo;
        cont.append(t);
        for (const m of vis) {
            const b = document.createElement('button');
            b.className = 'avionItem' + (EST.modelo === m ? ' on' : '');
            const c = RED.catDeModelo.get(m);
            const nom = NOMBRE_MODELO[m];
            b.innerHTML = `<b>${esc(nom ? nom : m)}</b><small>${nom ? esc(m) + ' · ' : ''}cat. ${CATS[c]} · ${String(FLOTA.enverg[m] || FLOTA.acft[m]?.b || '?').replace('.', ',')}&nbsp;m</small>`;
            b.onclick = () => { elegirAvion(m, -1); };
            cont.append(b);
        }
    };
    grupo('Los más comunes en El Dorado', comunes);
    grupo(comunes.some(pasa) ? 'Todos los demás' : 'Por tipo', resto);
    for (const b of Array.from(document.querySelectorAll('#catChips button')))
        b.classList.toggle('on', !EST.modelo && EST.cat === CATS.indexOf(b.dataset.cat));
    const n = CABEN.size;
    txt('avionResumen', hayAvion()
        ? (EST.modelo ? 'El ' + nomModelo(EST.modelo) : 'Categoría ' + CATS[EST.cat]) + ' cabe en ' + n + ' de ' + RED.n + ' posiciones'
        : 'Elige un avión para ver dónde cabe');
    $('btnAvion').classList.toggle('on', hayAvion());
}
function elegirAvion(modelo, cat) {
    EST.modelo = modelo;
    EST.cat = cat;
    recalcular();
    pintarAvion();
    pintarHoja();
    marcarSucio();
}
/* ---------- interfaz ---------- */
function abrir(id, si) {
    $(id).hidden = !si;
    if (si && id === 'avion')
        $('reglas').hidden = true;
    if (si && id === 'reglas')
        $('avion').hidden = true;
    const b = { menu: 'btnMenu', avion: 'btnAvion' }[id];
    if (b)
        $(b).classList.toggle('on', si && id !== 'avion' ? true : si && hayAvion() ? true : si);
    document.body.classList.toggle('conPanel', !oculto('avion') || !oculto('reglas'));
    document.body.classList.toggle('conMenu', !oculto('menu') || !oculto('e15'));
}
function conectarInterfaz() {
    $('btnMenu').onclick = () => { abrir('menu', oculto('menu')); abrir('avion', false); };
    $('menu').onclick = (e) => { if (e.target === $('menu'))
        abrir('menu', false); };
    $('btnAvion').onclick = () => { abrir('avion', oculto('avion')); abrir('menu', false); pintarAvion(); };
    $('cerrarAvion').onclick = () => abrir('avion', false);
    $('miAvion').onclick = () => { abrir('menu', false); abrir('avion', true); pintarAvion(); };
    $('miLimpiar').onclick = () => { abrir('menu', false); limpiarSeleccion(); };
    $('hojaCerrar').onclick = limpiarSeleccion;
    $('e15Cerrar').onclick = () => abrir('e15', false);
    $('e15').onclick = (e) => { if (e.target === $('e15'))
        abrir('e15', false); };
    $('btnVista').onclick = () => {
        EST.vista = EST.vista === 'real' ? 'esquema' : 'real';
        vistaEnBoton();
        aplicarVista();
        encenderFoto(encendida);
        $('fondo').style.display = EST.vista === 'real' ? '' : 'none';
        if (EST.seleccion.size)
            enfocar(true, 0);
        else
            irSector(sectorActual, 0);
        if (window.__fondoCam)
            window.__fondoCam();
        marcarSucio();
    };
    for (const c of Array.from(document.querySelectorAll('[data-capa]'))) {
        c.onchange = () => {
            EST.capas[c.dataset.capa] = c.checked;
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
        if (bajando)
            return;
        const chk = document.querySelector('[data-capa=fondo]');
        if (!chk.checked) {
            chk.checked = true;
            EST.capas.fondo = true;
            encenderFoto(true);
            guardaPref('foto', '1');
            marcarSucio();
        }
        bajando = true;
        const bien = await precargarFoto((hechas, total) => txt('satEstado', 'Bajando ' + hechas + ' de ' + total + ' imágenes…'));
        bajando = false;
        txt('satEstado', bien ? 'Foto lista para todo el aeropuerto.' : 'Algunas imágenes no llegaron; se piden otra vez cuando las mires.');
    };
    for (const b of Array.from(document.querySelectorAll('#segTamano button')))
        b.onclick = () => {
            EST.tamano = b.dataset.tam;
            document.querySelectorAll('#segTamano button').forEach((x) => x.classList.toggle('on', x === b));
            marcarSucio();
        };
    const atenuar = $('chkAtenuar');
    atenuar.onchange = () => { EST.atenuarNoCaben = atenuar.checked; marcarSucio(); };
    const multiple = $('chkMultiple');
    multiple.checked = EST.multiple;
    multiple.onchange = () => {
        EST.multiple = multiple.checked;
        /* al volver a una sola, se deja la última elegida */
        if (!EST.multiple && EST.seleccion.size > 1) {
            const ultima = [...EST.seleccion].pop();
            EST.seleccion.clear();
            EST.seleccion.add(ultima);
            tras();
        }
    };
    for (const b of Array.from(document.querySelectorAll('#catChips button')))
        b.onclick = () => {
            const c = CATS.indexOf(b.dataset.cat);
            elegirAvion(null, !EST.modelo && EST.cat === c ? -1 : c);
        };
    $('avionNinguno').onclick = () => elegirAvion(null, -1);
    $('avionBuscar').oninput = pintarAvion;
    const buscar = $('buscar');
    const ir = () => {
        const q = buscar.value.trim().toUpperCase();
        if (q === 'E15' && E15IDX.length > 1) {
            irA(PX[E15IDX[0]], PY[E15IDX[0]], Math.max(CAM.k, 1.2), 450);
            abrirE15();
            return;
        }
        const p = RED.indice.get(q);
        if (p === undefined)
            return;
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
    buscar.onkeydown = (e) => { if (e.key === 'Enter')
        ir(); };
    irDeBusqueda = (id) => { buscar.value = id; ir(); };
    conectarReglas();
    conectarCelular();
    pintarAvion();
}
