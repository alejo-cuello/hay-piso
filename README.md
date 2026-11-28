# hay-piso

Proyecto destinado al Aleph hackatón.

**¿Hay piso?** predice qué caminos rurales se cortan con la lluvia y cuándo reabren, y le arma al acopio el plan de despacho de camiones para sacar la cosecha a tiempo.

La demo simula la semana del jueves 28 de agosto al jueves 4 de septiembre de 2025 (192 horas) en 30 km alrededor de Arteaga, Santa Fe, con el temporal real del 30 y 31 de agosto. Un motor de reglas fijas calcula hora por hora el color de cada tramo de camino (verde, amarillo o rojo), las rutas y el plan. Una IA trabaja sobre ese estado: avisa antes de que se lo pidan, cambia el plan cuando se lo piden, mueve la cámara del mapa y redacta los mensajes. El modelo de lenguaje nunca calcula un color, una ruta ni una prioridad: los lee del motor.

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

- **Siguiente evento** (o flecha derecha) salta al próximo momento de la semana. **Reproducir** (o barra espaciadora) avanza el reloj. Un clic en la franja de abajo salta a esa hora.
- La franja de abajo muestra hoy y los 2 días siguientes; la lista "Días después de hoy" la amplía hasta 7. En la simulación, hoy es el día del reloj (la semana termina el jueves 4, así que al final se ven menos días). Con el botón **Hoy**, es la fecha real con el pronóstico en vivo.
- Tocá cualquier camino del mapa para ver su ficha: cuánta agua retiene, sus umbrales, la curva de la semana y por qué está de ese color.
- El panel de la derecha acepta preguntas, por ejemplo "¿Qué saco primero?" o "Mandá el camión 3 por otro lado".
- **Hoy** muestra el mapa de la fecha actual con el pronóstico en vivo de Open-Meteo.
- La ventana de la IA arranca abierta. Se cierra con la cruz o con Escape y queda el botón flotante **IA del acopio**, que cuenta los mensajes sin leer.
- El resto de los bloques, menos el mapa, arrancan cerrados y se abren con su botón de flecha. La columna de teléfonos queda como una tira angosta que cuenta los mensajes nuevos, y cada navegador recuerda lo que se abrió. La ventana de la IA y los bloques cerrados se abren solos cuando la IA espera una respuesta ahí.

## Pruebas

```bash
node --test tests/motor.test.mjs   # 7 pruebas del motor, la IA sin modelo y los momentos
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
- **Acopio, lotes, productores y camiones:** ficticios.
- **MapLibre GL JS** (`app/vendor/`): licencia BSD-3-Clause.

## Licencia

El código está bajo la licencia MIT (ver [LICENSE](LICENSE)). Los datos conservan sus propias licencias: los derivados de OpenStreetMap siguen bajo ODbL y los de Open-Meteo bajo CC BY 4.0. MapLibre GL JS mantiene su licencia BSD-3-Clause.
