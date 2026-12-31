# Restricciones PSN · El Dorado

Responde una sola pregunta, y la responde bien: **si pongo un avión aquí, ¿qué otras posiciones
quedo sin poder usar?** Y la pregunta al revés, que es la que uno se hace parado en la plataforma:
**¿quién me deja sin este puesto?**

No tiene ocupación, ni línea del tiempo, ni análisis de capacidad. Para eso está la otra
aplicación. Esta es solo el consultor de restricciones, y por eso abre en un segundo y pesa 169 KB.

## Qué hace

- **El mapa real** del aeropuerto, con foto aérea limpia (sin aviones, equipos ni puentes extendidos), y el **esquema** ordenado. 137 posiciones.
- **Tocas una posición** y te dice qué admite, de qué tipo es, qué puerta tiene, y:
  - **Al ocuparla**: qué posiciones se cierran y cuáles quedan limitadas, con el motivo de cada una.
  - **Al revés**: qué posiciones, al ocuparse, la dejan a ella sin uso.
- **Eliges un avión** (por tipo o por categoría) y el mapa marca con un aro verde dónde cabe, atenúa
  donde no, y te dice en cuántas de las 137 entra. Las restricciones se recalculan con ese avión.
- Por defecto se elige **una posición a la vez**. En el menú se puede prender *elegir varias*
  para ver el efecto combinado; ahí, si tocas una que las elegidas ya restringen, no se suma y
  sale un aviso diciendo cuál la restringe.
- **Todas las restricciones explicadas** en español corriente, con buscador, y un **editor** para
  crearlas, cambiarlas o borrarlas. Los cambios se guardan en el equipo; se exportan como
  `reglas.json` para reemplazar `datos/reglas.json` y que queden para todos.
- Se instala en el celular y **funciona sin señal**.
- **No pide nada a la red al abrir.** El mapa de vectores va dentro del archivo. La foto
  aérea está apagada y es opcional: se enciende en el menú, y ahí se puede bajar
  completa si quieres moverte sin esperas.

## Las dos entregas

| | Qué es |
|---|---|
| `dist/index.html` | Un solo archivo de 169 KB. Doble clic y funciona, sin instalar nada |
| `dist/app/` | La misma aplicación publicable: se instala en el celular y guarda el satélite para abrir sin red |

## Cómo está hecha

TypeScript, sin librerías, sin servidor. El mapa es un **lienzo (canvas)**, no 7.000 elementos en
el documento. Las 153 reglas se compilan **una vez** a tablas de enteros con un índice por posición
de origen y otro por posición afectada; consultar cuesta microsegundos.

```
src/nucleo/   sin pantalla
  10-tipos      categorías, tipos de dato, efectos
  20-red        las 137 posiciones y las 153 reglas en tablas, en los dos sentidos
src/ui/
  10-estado     qué se está mirando
  20-siluetas   cada tipo de avión, dibujado una vez como Path2D
  30-lienzo     el mapa: capas, cámara, capa fija, recorte de lo que no se ve
  40-gestos     arrastrar, pellizcar, rueda, toque
  50-fondo      el satélite, en su propia capa, solo del área del aeropuerto
  80-reglas     la lista de restricciones explicada y su editor
  90-app        la interfaz
datos/        reglas, geometría del mapa real, esquema y siluetas
  fuente/     lo que exporta la aplicación original, antes de aplicarle lo guardado
herramientas/ armar.mjs · probar.py · exportar.py
```

Tres comandos:

```
node herramientas/armar.mjs                 # compila y arma las dos entregas
python3 -I herramientas/probar.py --shot    # humo en tres pantallas + medición
python3 -I herramientas/exportar.py         # rehace los datos desde datos/fuente/
```

## Lo medido

| | |
|---|---|
| Abrir, sin internet | **0,1 s** · cero peticiones a la red |
| Arrastrar el mapa, procesador frenado 8×, pantalla de triple densidad | **16,7 ms por cuadro**, el tope de la pantalla |
| Tamaño del archivo suelto | **169 KB** |

El motor de reglas es el mismo que el de la aplicación grande, verificado contra el original con
21.235 comparaciones (137 posiciones × 6 categorías + 137 × 149 modelos) sin una sola diferencia.

## De dónde salen los datos

- `datos/reglas.json`: las 137 posiciones con su categoría mínima y máxima, y las 153 reglas de
  restricción. Es la misma tabla que usa la aplicación grande.
- `datos/geo_mapa.json`: proyección, calles de rodaje, edificios y plataformas, de OpenStreetMap,
  corregidos a mano. De referencia, no cartografía oficial.
- La foto aérea es la ortoimagen Bogotá 2025 de IDECA (CC BY 4.0), limpiada en el proyecto del mapa grande. Solo se pide si la enciendes. No cubre la esquina de las G ni los alrededores: ese piso es una recreación (`herramientas/zona_g.py`), hecha con los contornos de OpenStreetMap y texturas de la misma foto.
- Los aviones son los del modelo 3D del mapa grande vistos desde arriba (`datos/aviones.json`, sale de `herramientas/aviones.py`). El color del borde dice el estado de la posición.

No es la asignación real de OPAIN: sirve para consultar y planear, no para operar.

## Si cambian las reglas o se mueven posiciones

Este repositorio es independiente: trae en `datos/fuente/` los tres archivos que exporta la
aplicación original (`emb.json`, `geo_mapa.json`, `reglas.json`) y los convierte él mismo.

1. Copia esos tres archivos actualizados a `datos/fuente/`.
2. `python3 -I herramientas/exportar.py` — aplica encima las posiciones y reglas que estén
   guardadas dentro de `emb.json` (sin eso, 127 posiciones quedan mal ubicadas).
3. `node herramientas/armar.mjs` y `python3 -I herramientas/probar.py`.

Para un cambio suelto de una regla basta editar `datos/reglas.json` y volver a armar, pero
entonces conviene hacer el mismo cambio en la aplicación grande (`mapa-psn-el-dorado`), que
usa la misma tabla.

## Lo que se aprendió midiendo

- Dibujar el mapa entero cuesta **2 a 4 ms** con el procesador frenado ocho veces. El dibujo
  nunca fue el problema.
- Lo que decidía la fluidez era **cuántos píxeles tiene que pintar el navegador**: en una
  pantalla de doble densidad son cuatro veces más. Por eso, **mientras se arrastra se baja la
  densidad** y al soltar se devuelve la nitidez. Con eso pasó de 33 a 16,7 ms por cuadro.
- Guardar las capas quietas en una lámina aparte para pegarla corrida **salió peor**: copiar
  esa lámina costaba 83 ms por cuadro, más que volver a trazar todo. Se quitó.
- Las posiciones del mapa real salen de `geo_mapa.json` **más las correcciones que el usuario
  guardó en la v1** (`emb.json`). Se aplican con `herramientas/exportar.py`. Sin eso, 127
  posiciones quedan donde estaban antes de acomodarlas.
- La **E15** es un solo puesto con cinco variantes según el avión; en el mapa se dibuja una sola,
  como en la versión original, y cambia a la variante que admite el avión elegido.
