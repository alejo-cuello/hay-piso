# Icono de marca

Una gota de lluvia cortada por dos huellas de tractor. Quedan tres piezas apiladas, como los granos de una espiga, en el orden de un semáforo: `cortado` arriba, `dudoso` al medio y `firme` abajo.

## Archivos

| Archivo | Para qué |
| --- | --- |
| `icono.svg` | El icono en color, sin fondo. Va sobre `suelo`, `suelo-1` o `suelo-2`. |
| `icono-ficha.svg` | El icono dentro de una ficha `suelo-2` de esquinas redondeadas. Es el favicon y la versión para fondos claros o fotos. |
| `icono-tinta-clara.svg` | Una sola tinta (`papel`), para fondos oscuros donde no puede haber color. |
| `icono-tinta-oscura.svg` | Una sola tinta (`sobre-papel`), para `papel` y otros fondos claros. |
| `estados/ficha-firme.svg`, `estados/ficha-dudoso.svg`, `estados/ficha-cortado.svg` | Icono vivo: una pieza encendida y las otras dos apagadas en `tinta-4`. |
| `png/icono-1024.png`, `png/icono-ficha-1024.png`, `png/icono-tinta-clara-1024.png` | Para slides y video cuando la herramienta no acepta SVG. Fondo transparente. |
| `png/favicon-32.png` | Favicon en PNG, para donde no se pueda usar el SVG. |
| `png/apple-touch-icon.png` | 180 × 180, cuadrado y opaco: el teléfono le redondea las esquinas. |

## Favicon

Ajustar las rutas a donde la app sirva esta carpeta.

```html
<link rel="icon" type="image/png" sizes="32x32" href="icono/png/favicon-32.png">
<link rel="icon" type="image/svg+xml" href="icono/icono-ficha.svg">
<link rel="apple-touch-icon" href="icono/png/apple-touch-icon.png">
```

## Tamaños y aire

- Con ficha se usa desde 16 px. Sin ficha, desde 24 px: más chico, la gota deja de reconocerse.
- Alrededor del icono queda libre un margen de un cuarto de su alto.
- Junto al nombre: el icono va a la izquierda de «¿Hay piso?», con un lado de 1,5 veces el tamaño de letra y una separación de 0,35 veces ese tamaño, centrado en vertical.
- El icono no se combina con la línea de piso en la misma marca: dicen lo mismo.

## Icono vivo

Uso opcional, que la app de referencia no tiene: el icono muestra el estado general encendiendo una sola pieza. `firme` es la de abajo, `dudoso` la del medio y `cortado` la de arriba.

- Nunca hay dos piezas encendidas.
- Cada color queda siempre en su pieza.

## Qué no hacer

- No cambiar el orden de los colores ni usar otros.
- No girarlo, inclinarlo ni deformarlo.
- No agregarle contorno, sombra ni degradado.
- No usar la versión en color sobre `papel` ni sobre fotos: ahí va la ficha o una tinta.
- No reemplazarlo por un semáforo de tres círculos ni sumarle un destello de IA.

## Construcción

En una caja de 64 × 64:

- La gota es una punta en (32, 4) y un círculo de radio 19 con centro en (32, 40), unidos por sus dos tangentes.
- Los dos cortes en V son perpendiculares a los lados rectos de la gota. Medido sobre un lado desde la punta, la pieza roja va de 0 a 14,5, la ámbar de 19,1 a 29,6 y la verde empieza en 34,2.
- Cada pieza crece 1 unidad hacia afuera y sus esquinas salientes quedan redondeadas con radio 1. Las muescas quedan en ángulo vivo. Entre piezas se ven 2,6 unidades de fondo.
- En la ficha el icono va al 76 %, centrado, sobre un cuadrado `suelo-2` de radio 14.

Colores: `cortado` `#f25744`, `dudoso` `#f5b82e`, `firme` `#22c497`, ficha `suelo-2` `#231f1b`, pieza apagada `tinta-4` `#675f54`, tintas `papel` `#f1eadc` y `sobre-papel` `#1a1612`.

Los archivos llevan el color escrito, porque un SVG usado como imagen no lee los tokens. Si cambia uno de esos tokens hay que volver a generar los archivos.
