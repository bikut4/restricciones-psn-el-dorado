# Restricciones PSN · El Dorado — notas para Claude

Este repositorio es **una sola aplicación**: el consultor de restricciones entre posiciones de
estacionamiento de El Dorado. Es independiente. La aplicación grande (mapa con ocupación,
línea del tiempo y análisis de capacidad) vive en **otro repositorio**, `bikut4/mapa-psn-el-dorado`,
y se trabaja **en otro chat**. No mezclar las dos.

## Lo que hay que saber antes de tocar nada

- **TypeScript sin librerías, sin bundler y sin red.** Los archivos de `src/` no tienen
  `import`/`export`: comparten ámbito global y los concatena `herramientas/armar.mjs`.
  No se pueden instalar paquetes: el contenedor no tiene salida a internet salvo el proxy.
- **El mapa es un lienzo (canvas)**, no elementos del documento.
- **Las reglas se compilan una vez** a tablas de enteros (`Uint16Array`/`Uint8Array`) con índice
  por posición de origen y por posición afectada. Ver `src/nucleo/20-red.ts`.
- **Las posiciones del mapa real** no son las de `geo_mapa.json` tal cual: encima van las
  correcciones que el usuario guardó en la v1, dentro de `emb.json`. Las aplica
  `herramientas/exportar.py`. Si alguien exporta el archivo base sin eso, 127 posiciones quedan
  mal ubicadas, y el usuario lo nota.
- **La E15** es un solo puesto con cinco variantes (E15A–E15D); en el mapa se dibuja una sola.

## Los tres comandos

```
node herramientas/armar.mjs                 # compila y arma dist/index.html y dist/app/
python3 -I herramientas/probar.py           # humo en teléfono, horizontal, computador y app
python3 -I herramientas/exportar.py         # rehace datos/ desde datos/fuente/
```

Antes de dar algo por terminado: `armar` y `probar`, y que `probar` diga **TODO BIEN**.

## Lo que el usuario pidió y hay que conservar

- Que **no pida nada a la red al abrir** (la foto satelital es opcional y se enciende en el menú).
- Que el movimiento del mapa sea fluido: mientras se arrastra se baja la densidad de píxeles.
  **No** volver a meter una capa fija cacheada: se midió y salió peor (83 ms por cuadro).
- Que los mensajes digan en español corriente qué pasa y por qué
  («no se puede usar · mientras la 38 esté ocupada con cualquier avión»).
- Que por defecto se elija **una sola posición**, con casilla en el menú para varias, y que al
  sumar una posición ya restringida no se elija y salga el aviso.

## Lo que no se hace

- Flightradar24 prohíbe la extracción automatizada: no se usa.
- `eldorado.aero` tiene control antibot: no se resuelven captchas.
- No se piden ni se manejan credenciales ni claves del usuario.

## Textos editables (v129)

- `src/textos.js` es una **copia idéntica** de `src/textos.js` de `bikut4/mapa-psn-el-dorado-ocupacion`; `armar.mjs` lo mete
  en `/*@textos@*/`. El editor vive allá (`textos/`). Si cambias textos de esta aplicación, rehaz allá la lista con
  `python3 -I tools/textos.py --estudio <esta carpeta>`. En la versión en línea pide `textos.json` (los textos publicados);
  el archivo suelto no pide nada a la red.

## Clave de edición (v140)

- `src/clave.js` es **copia idéntica** de la de `bikut4/mapa-psn-el-dorado-ocupacion`; `armar.mjs` la mete después de `textos.js`.
  **La clave nunca se escribe en el repositorio** (es público): solo su huella, que cambia `tools/clave.py` de allá.
  Lo protegido se lista al final de `src/pagina.html` (`CLAVE.protege`). Ver y exportar las reglas es libre.

## Estilo visual (v96)

- `src/estilo.js` es una **copia idéntica** del manual de estilo de `bikut4/mapa-psn-el-dorado-ocupacion`
  (`src/estilo.js`). `armar.mjs` lo mete en `/*@estilo@*/`. La paleta y los tamaños se eligen en el menú
  de inicio de ese repositorio (mismo localStorage, clave `psn_v96_estilo`); aquí solo queda el botón
  claro / oscuro (`psn_theme_eldorado_v27`). Si cambias `estilo.js`, cámbialo en los tres repositorios.
- Las variables de `estilos.css` (`--tinta`, `--papel`, `--acento`…) apuntan a las del manual al final de la hoja.

## Celular primero (dic 2026)

- `src/ui/90-app.ts`, sección «celular»: sectores (`SECTORES`, `irSector`), hoja en tres alturas (`hojaEn`: baja / media / alta, se arrastra
  desde `#hojaAgarre`), `libre()` = lo que la hoja y las barras dejan libre y `enfocar()` = la elegida y las que afecta, dentro de ese espacio.
  Preferencias en `psn_estudio_*` (sector y foto). Al final de `estilos.css` están las reglas de teléfono de pie y de lado.
- Foto: `src/ui/50-fondo.ts` lee los cuadros de la página publicada del mapa grande (`simulacion/piso/`), **solo si el usuario la enciende**.
  `datos/piso.json` (índice, puentes recogidos y puntos de parada) sale de `python3 -I herramientas/piso.py <carpeta del mapa grande>`:
  córrelo si allá cambia la foto.
- Las G: `SALIDAS` en `10-estado.ts` (por la G6 o por la G4) sale de los textos `MOVE:` de las reglas. El trazado sobre el mapa es guía.
- `datos/fuente/` es copia de `data/{emb,reglas,geo_mapa}.json` del mapa grande: si cambian allá las reglas, cópialos y corre `exportar.py`.

## Aviones reales y piso completo (31 dic 2026)

- `datos/aviones.json` (imágenes, `de` = modelo → imagen) y `datos/flota.json` (medidas y nombres) salen de `python3 -I herramientas/aviones.py http://127.0.0.1:PUERTO/`
  con una copia del mapa grande servida ahí. Córrelo si allá cambian los modelos o las medidas. En la app llegan después de abrir (`ponerAviones`);
  mientras tanto, y si faltan, se ve la silueta. `estampaDe` (`20-siluetas.ts`) pone el borde y el tinte según el estado (`suave`, `fuerte`, `elegida`).
- La foto no trae la zona G ni los alrededores: `herramientas/zona_g.py <mapa grande>` recrea ese piso en `datos/piso_g/` (`r0` todo el mapa, `r{i}_{j}` la
  esquina a 25 cm), con transparencia: va **encima** de la foto y se funde con ella. El archivo suelto lo pide a la página publicada (`dist/app/piso/`).
