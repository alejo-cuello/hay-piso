# Cómo predice el estado de los caminos

La app tiene dos piezas, y en ninguna interviene el modelo de lenguaje:

- **El semáforo:** reglas fijas que dan el color de cada tramo en cada hora a partir de una serie de lluvia.
- **Las vistas del clima:** deciden qué serie de lluvia se le pasa al semáforo. Con la lluvia que cayó se pinta el mapa; con el pronóstico se anticipan cortes y reaperturas.

## 1. El color: un balde de agua por tramo

Está en `app/motor/semaforo.js` (función `simular()`), con los valores en `parametros.js`. Solo entran los 3.361 tramos de tierra o ripio; el asfalto y las calles de pueblo son siempre verdes.

Cada tramo lleva una cuenta de **agua retenida** `m`, en milímetros. Arranca en 0 y cada hora se actualiza con la lluvia y la humedad del suelo de su celda de Open-Meteo:

```
humRel = (hum − hum_base) / (hum_sat − hum_base)   recortada entre 0 y 1
vida   = vidaMedia × (1 + 0,5 × humRel)
m      = m × 2^(−1/vida) + lluvia[h]
```

Es un decaimiento exponencial: el tramo pierde la mitad del agua cada `vida` horas, y seca más lento si el suelo está mojado. Cada tramo tiene además dos constantes que salen de sus datos de OpenStreetMap:

- **firmeza:** multiplica los umbrales. Es categoría (terciario 1,3; huella 0,8) × ripio 1,6 × exposición al agua (vado 0,6; alcantarilla 0,8; cerca del agua 0,9).
- **vidaMedia:** es 5 h × factores de secado equivalentes × `(1 + 5·e^(−distancia_al_agua / 1500 m))`. El último factor representa los bajos cerca de un curso de agua.

Por ejemplo, una huella que cruza un arroyo sin puente se corta con 30 × 0,8 × 0,6 = 14,4 mm y pierde la mitad cada 67,5 h. Un camino terciario a 5 km del agua aguanta 39 mm y pierde la mitad en unas 3,5 h.

Los colores cambian con histéresis, para que un tramo no parpadee ni reabra mientras llueve. Todos los umbrales van multiplicados por la firmeza:

| De | A | Cuando |
| --- | --- | --- |
| Verde | Amarillo | m ≥ 15 |
| Verde o amarillo | Rojo | m ≥ 30 |
| Rojo | Amarillo | m < 17 y ninguna hora con 0,5 mm o más en las últimas 6 h |
| Amarillo | Verde | m < 10, sin lluvia y al menos 3 h en amarillo |

Funciones relacionadas:

- `explicar()` devuelve todo lo que usó el cálculo y una frase en español. Es lo que muestra la ficha y lo que lee la IA.
- `horasParaVerde()` invierte el decaimiento: `techo(vida × log2(m / (10 × firmeza)))`.
- Si un camionero responde por un tramo amarillo, el tramo pasa a verde o rojo mientras el motor lo siga teniendo amarillo (`mundo.reportar()`).

Los parámetros se calibraron contra nueve condiciones (`scripts/04-semaforo.mjs`). Las pruebas comparan el motor hora por hora con `data/estados.json`.

## 2. La anticipación: qué lluvia ve el plan

Está en `app/motor/mundo.js`. El plan nunca mira la lluvia real futura: corre el mismo `simular()` sobre una **vista**, que es la lluvia que se conocía en ese momento.

- **`vistaDia(d)`:** lluvia real hasta el inicio del día D y, desde ahí, el pronóstico por hora emitido ese día (`pronosticos.json`). La humedad queda fija en la última observada.
- **`vistaEnCurso(h)`:** se usa cuando ya empezó a llover, es decir cuando la media de la zona llega a 0,5 mm/h (sábado 30 a las 11:00).
  - Toma la lluvia real hasta `h` y reparte lo previsto para las 48 h siguientes, en partes iguales, en las 12 h siguientes.
  - Se rehace cada 3 h con lo observado, hasta la primera medianoche cuyo pronóstico da menos de 5 mm (lunes 1 a las 00:00).
  - Concentra la lluvia porque el pronóstico erra el horario, y porque una lluvia pareja y suave no corta un camino que seca rápido: con 3 mm/h la cuenta se estanca cerca de 22 mm, debajo del umbral.
- **`creencia(h)`:** elige la vista que el plan cree en la hora h. Durante el temporal es la de lluvia en curso más reciente; el resto del tiempo, la del día.

Sobre la vista creída se buscan las rutas por el camino más corto (Dijkstra), sin pasar por tramos rojos ni privados:

- El **corte previsto** de un lote es la primera hora en que se queda sin salida.
- La **reapertura prevista** (`mundo.reapertura()`) es la primera hora en que vuelve a tener salida.
- El corte previsto define la urgencia del despacho: toneladas ponderadas divididas por las horas de jornada que quedan hasta el corte.

Cada vista calcula su propio temporal, así que una proyección nunca se entera de la lluvia real. La prueba de eso: la propuesta del jueves sale idéntica en una copia de los datos donde después no llueve.
