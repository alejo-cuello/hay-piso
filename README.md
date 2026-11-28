# hay-piso

Proyecto destinado al Aleph hackatón.

**¿Hay piso?** predice qué caminos rurales se cortan con la lluvia y cuándo reabren, y le arma al acopio el plan de despacho de camiones para sacar la cosecha a tiempo.

La demo simula la semana del jueves 28 de agosto al jueves 4 de septiembre de 2025 (192 horas) en 30 km alrededor de Arteaga, Santa Fe, con el temporal real del 30 y 31 de agosto. Un motor de reglas fijas calcula hora por hora el color de cada tramo de camino (verde, amarillo o rojo), las rutas y el plan. Una IA trabaja sobre ese estado: avisa antes de que se lo pidan, cambia el plan cuando se lo piden, mueve la cámara del mapa y redacta los mensajes. El modelo de lenguaje nunca calcula un color, una ruta ni una prioridad: los lee del motor.

El aspecto sigue el sistema de diseño de `app/design-system/`. Por ahora están aplicadas la base (colores y tipografías) y la marca, con su icono en la pantalla de carga, en el encabezado, en el botón "Gestión" y en la pestaña; el resto de las etapas está en `propuesta-sistema-de-diseno.md`.

## Cómo correrla

Hace falta Node 20 o más nuevo. No hay dependencias ni paso de compilación.

```bash
node server.mjs
```

y abrir <http://localhost:8787>.

La IA es opcional. Sin clave, la app usa textos de respaldo armados con los números del motor y recorre la semana completa igual. Para usar el modelo, copiá `.env.example` a `.env` y completá `GEMINI_API_KEY`. La clave vive solo en el servidor: nunca llega al navegador ni al repositorio (`.env` está en `.gitignore`).

| Variable | Para qué |
| --- | --- |
| `GEMINI_API_KEY` | Clave de Gemini (Google AI Studio) |
| `IA_MODELO` | Opcional. Por defecto `gemini-3.6-flash` |
| `IA_PENSAMIENTO` | Opcional. `minimal`, `low`, `medium` o `high` |
| `PORT` | Opcional. Por defecto 8787 |

Opciones por línea de comandos: `--puerto=8788`, `--modelo=gemini-3.8-flash` y `--demora-ia=12000` (demora cada respuesta del modelo, para ensayar el texto de respaldo).

Con Docker:

```bash
docker build -t hay-piso .
docker run -p 8787:8787 -e GEMINI_API_KEY=tu_clave hay-piso
```

## Cómo se usa

- El botón **Balance**, arriba a la derecha, abre una ventana con los contadores de toneladas (En riesgo, Salieron a tiempo y Embolsadas), qué cuenta cada uno, el total y un detalle por lote que arranca cerrado. El reloj sigue corriendo y los números se actualizan. En el modo Hoy el botón se oculta.
- El botón flotante rojo **Demo** muestra en la barra de arriba la fecha, la hora, la lluvia y los controles de la semana, y se oculta mientras la caja está abierta. Al abrirla, el borde de la caja parpadea y después late el primer botón a presionar (**Siguiente evento**, o **Volver a la semana** en el modo Hoy), hasta que se toca algún botón. La caja se cierra con su cruz o al presionar **Hoy**, y entonces vuelve el botón Demo. Al cargar arranca cerrada. Los atajos de teclado funcionan aunque esté cerrada.
- **Siguiente evento** (o flecha derecha) salta al próximo momento de la semana. Mientras el reloj avanza aparece **Pausar** al lado. La barra espaciadora hace avanzar o pausa el reloj. Un clic en la franja de abajo salta a esa hora.
- La franja de abajo muestra hoy y los 2 días siguientes; la lista "Días después de hoy" la amplía hasta 7. En la simulación, hoy es el día del reloj (la semana termina el jueves 4, así que al final se ven menos días). Con el botón **Hoy**, es la fecha real con el pronóstico en vivo.
- Tocá cualquier camino del mapa para ver su ficha: cuánta agua retiene, sus umbrales, la curva de la semana y por qué está de ese color.
- El panel de la derecha acepta preguntas, por ejemplo "¿Qué saco primero?" o "Mandá el camión 3 por otro lado".
- La app abre con la vista satelital y 5 km a la redonda de Arteaga. Cuando la semana avanza, la cámara muestra toda la zona y encuadra cada evento. Los lotes quedan fuera de la vista inicial (el más cercano está a unos 6 km).
- Arriba a la izquierda del mapa, **Mapa / Satélite** cambia el fondo. Arranca siempre en satélite. La imagen satelital es un mosaico fijo de 2016: sirve para ubicarse, no muestra el estado de los caminos. Su atribución está en **Fuentes**, abajo a la izquierda del mapa.
- **Hoy** muestra los caminos desde la hora actual hasta el final del séptimo día siguiente, con la lluvia por hora que pronostica Open-Meteo y el mismo semáforo de la simulación:
  - Todo se maneja desde la franja de abajo. Un clic en el **nombre de un día** muestra el **peor estado** de cada camino en ese día (hoy cuenta desde la hora actual). Un clic en el **gráfico**, o arrastrar sobre él, muestra una hora puntual; con el teclado, las flechas avanzan de a una hora e Inicio vuelve a la actual. El modo abre en la hora actual.
  - Una línea resume el día u hora elegidos: lluvia, porcentaje de kilómetros de tierra en cada estado y cantidad de lotes sin salida (sus nombres aparecen al pasar el mouse). Esos lotes también se marcan en el mapa. Los lotes se revisan hora por hora.
  - En el celular, las columnas son más anchas y el resto de los días aparece deslizando la franja hacia el costado.
  - Al tocar un camino o un lote, la ficha dice cómo estará y cuándo se prevé que se corte o se vuelva a pasar. Si dice que no hay cortes previstos, es solo hasta el final de esos días.
  - La franja se abre con los 7 días siguientes y, al volver a la semana, queda como estaba.
  - Si no se puede consultar la lluvia por hora, la app lo avisa y no muestra estados.
- El chat de Silo arranca cerrado: se abre con el botón flotante **Gestión**, que cuenta los mensajes sin leer, y se cierra con la cruz o con Escape.
- La columna de WhatsApp, a la izquierda, arranca abierta con sus dos teléfonos. La franja de abajo y los bloques chicos arrancan cerrados y se abren con su botón de flecha. Los teléfonos, la franja y el chat vuelven a su estado inicial en cada carga. El chat y los bloques cerrados se abren solos cuando la IA espera una respuesta ahí.

## Pruebas

```bash
node --test tests/*.test.mjs       # 12 pruebas: motor, IA sin modelo, momentos y pronóstico de "Hoy"
node scripts/04-semaforo.mjs       # las nueve condiciones del semáforo
node scripts/06-plan.mjs           # las condiciones del plan
node scripts/08-ia.mjs             # con el servidor andando y la clave cargada
```

`04-semaforo.mjs` y `06-plan.mjs` vuelven a escribir `data/estados.json`, `data/semaforo-por-hora.csv` y `data/eventos.json`.

## Estructura

```
server.mjs          Servidor: archivos estáticos, /data, /api/estado, /api/hoy, /api/ia
servidor/           Pronóstico en vivo (Open-Meteo) y llamada al modelo (Gemini)
app/motor/          Semáforo, ruteo, clima, plan de despacho y consultas. JavaScript puro: corre en Node y en el navegador
app/ia/             Acciones de la IA, guion de cada momento, textos de respaldo y resumen del estado para el modelo
app/ui/             Mapa (MapLibre), franja de la semana, panel de la IA, teléfonos de WhatsApp simulado y bloques desplegables
app/vendor/         MapLibre GL JS 4.7.1
data/               Datos ya procesados; los originales están en data/raw/
scripts/            Cómo se armaron los datos (npm run datos los rehace)
tests/              Pruebas del motor
```

## Datos y fuentes

- **Caminos, cursos de agua y pueblos:** © colaboradores de [OpenStreetMap](https://www.openstreetmap.org/copyright), bajo la licencia [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Incluye `data/tramos.geojson`, `data/agua.geojson`, `data/localidades.json` y lo que derivan de ellos, más `data/raw/red.json` y `data/raw/localidades.json`. Las distancias de referencia de `data/raw/osrm-*.json` salen del servidor de demostración de [OSRM](https://project-osrm.org/), que usa datos de OpenStreetMap.
- **Lluvia, humedad del suelo, pronósticos y elevación:** [Open-Meteo](https://open-meteo.com/), bajo la licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Incluye `data/clima.json`, `data/pronosticos.json` y los archivos de clima, corridas, elevación y pronóstico en `data/raw/`.
- **Imagen satelital** (`app/satelite/`): [EOxCloudless](https://cloudless.eox.at) de EOX IT Services GmbH (contiene datos Copernicus Sentinel 2016 modificados), bajo la licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Es la capa de 2016; se arma con `node scripts/10-satelite.mjs`.
- **Tipografías** (`app/design-system/fonts/`): Archivo, Archivo Narrow y Chivo Mono, de Omnibus-Type, bajo la licencia SIL Open Font License 1.1. El texto de cada una está en la misma carpeta (`OFL-*.txt`).
- **Acopio, lotes, productores y camiones:** ficticios.
- **MapLibre GL JS** (`app/vendor/`): licencia BSD-3-Clause.

## Licencia

El código está bajo la licencia MIT (ver [LICENSE](LICENSE)). Los datos conservan sus propias licencias: los derivados de OpenStreetMap siguen bajo ODbL y los de Open-Meteo bajo CC BY 4.0. La imagen satelital sigue bajo CC BY 4.0. MapLibre GL JS mantiene su licencia BSD-3-Clause.
