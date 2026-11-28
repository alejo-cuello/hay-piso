# Cómo se calculan las toneladas de los contadores

La ventana **Balance** (se abre con el botón de arriba a la derecha) muestra tres contadores: **En riesgo**, **Salieron a tiempo** y **Embolsadas**, con el detalle por lote. Los calcula el motor del plan de despacho (`app/motor/plan.js`) y los muestra `pintarHora()` en `app/main.js`. El modelo de lenguaje no calcula ninguno: los textos de la IA leen los mismos números, del mismo estado y la misma hora.

## Dónde está cada tonelada

Hay 8.250 t repartidas en 14 lotes (`data/lotes.json`). En cada hora, cada tonelada de cada lote está en uno de cuatro lugares:

| Lugar | Qué es |
| --- | --- |
| `campo` | En el lote, sin protección |
| `bolsa` | En el lote, dentro de un silobolsa |
| `viaje` | Arriba de un camión, camino al acopio |
| `entregado` | Ya en el acopio |

La suma de los cuatro da siempre 8.250. Las pruebas (`tests/motor.test.mjs`) lo comprueban en cada una de las 192 horas.

## Qué muestra cada contador

El temporal va de la primera a la última hora con 0,5 mm o más de lluvia media en la zona: del sábado 30 a las 11:00 al lunes 1 a las 00:00.

| Contador | Mientras dura el temporal | Desde que termina |
| --- | --- | --- |
| En riesgo | `campo`: lo que sigue sin proteger en el campo en esa hora | Pasa a decir "Quedaron en riesgo" y queda fijo en lo que había en `campo` al terminar |
| Salieron a tiempo | `entregado + viaje` | Queda fijo en el valor del final del temporal |
| Embolsadas | `bolsa` | Queda fijo en el valor del final del temporal |

- **Un camión cargado ya cuenta como "a tiempo"**, aunque no haya llegado: ese grano ya salió del campo.
- **Antes del final, los tres contadores suman 8.250.** Al terminar el temporal se congelan, así que el balance de la tormenta sigue sumando 8.250 aunque después se saquen las bolsas en camión.
- **Lo que sale después del temporal no cuenta como "a tiempo".** Aparece debajo de "Embolsadas" como "ya retiradas": `entregado + viaje − a tiempo`.
- **Mientras dura el temporal**, ese mismo renglón muestra cuántos lotes con grano están sin salida.

En el código, `contadores()` suma los lotes y `paso()` congela cada lote en la hora de fin (`aTiempo = entregado + viaje`, `riesgo = campo`). El valor de "Embolsadas" ya congelado lo toma `pintarHora()` de la historia en esa hora.

## Cómo se mueven las toneladas, hora por hora

`paso()` en `app/motor/plan.js` hace cuatro cosas en orden:

1. **Vuelven los camiones:** la carga de cada camión que terminó su viaje pasa de `viaje` a `entregado`.
2. **Lotes que pierden la salida:** un lote no tiene salida cuando no queda ruta desde el acopio sin tramos rojos. Si en ese momento el plan está activo, el lote tiene silobolsa, le queda grano en el campo y ya empezó el temporal, todo su `campo` pasa a `bolsa`, porque el productor fue avisado. Sin plan nadie avisa y no se embolsa nada.
3. **Fin del temporal:** se congela el balance de cada lote, como se explicó antes.
4. **Despacho, entre las 06:00 y las 21:00:** cada camión libre carga 30 t (primero del campo y después de la bolsa) del primer lote de la lista que cumpla tres condiciones:
   - tiene ruta en esa hora;
   - tiene menos de 4 camiones asignados;
   - el viaje termina antes de las 21:00. Un viaje dura `techo(2 × km / 40 + 1,5)` horas.

El orden de la lista depende de si el plan está aprobado:

| | Camiones | Orden de los lotes |
| --- | --- | --- |
| Ritmo normal (sin plan) | 6 | El día programado de cada lote, sin adelantar ninguno |
| Con plan | 12, desde el jueves 28 a las 08:00 | Urgencia, de mayor a menor |

```
urgencia = (campo × 2 si no tiene silobolsa, × 1 si tiene  +  bolsa × 0,2) / horas de jornada hasta el corte previsto
```

El corte previsto sale de la vista del clima que el plan cree en esa hora (ver `prediccion-caminos.md`). Si no hay corte previsto, el divisor es 1.000.

## Sin plan y con plan

`app/control.js` corre la semana completa dos veces:

- **`sinPlan`:** ritmo normal, sin ninguna decisión. Es la referencia y nunca cambia.
- **`semana`:** lo que decidió la coordinadora. Incluye aprobar el plan, mover un lote de día, asignar un camión, evitar un tramo y las respuestas de los camioneros. Cada decisión vale desde la hora en que se tomó y vuelve a correr la semana.

Los contadores muestran `semana`. Si el plan está aprobado, debajo de "En riesgo" y de "Salieron a tiempo" aparece el valor de `sinPlan` en esa misma hora ("sin plan: 5.790 t"). Si no está aprobado, dice "a ritmo normal".

Resultado al final del temporal (lunes 1 a las 00:00):

| | Salieron a tiempo | Embolsadas | En riesgo | Total |
| --- | --- | --- | --- | --- |
| Sin plan | 2.460 t | 0 t | 5.790 t | 8.250 t |
| Con plan | 4.860 t | 2.730 t | 660 t | 8.250 t |

Por ejemplo, el sábado 30 a las 23:00:

- **Sin plan:** 5.790 t en riesgo, 2.460 t a tiempo, nada embolsado y 11 lotes sin salida. Es lo que muestra `hay-piso.html`.
- **Con plan:** 660 t en riesgo, 4.740 t a tiempo y 2.850 t embolsadas.

Antes del final, los camiones del plan todavía sacan 120 t de las bolsas: por eso al cierre quedan 4.860 t a tiempo y 2.730 t embolsadas.
