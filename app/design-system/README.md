**El color es dato.** En ¿Hay piso? solo cuatro colores tienen tono, y cada uno es algo que se midió: `firme` (se pasa), `dudoso`, `cortado` y `lluvia`. Todo lo demás es tierra oscura y tinta clara. La única superficie clara de la pantalla es `papel`, y marca dónde actúa la persona o qué eligió la IA.

Si un elemento necesita color y no es un estado de camino ni agua, no lleva color.

## Contenido

- Escribir de vos, en rioplatense y con frases cortas, como ya habla la app: «Tocá cualquier camino», «Pedile algo a la IA…», «Viene lluvia.»
- Nombrar los estados siempre igual: **Se pasa**, **Dudoso**, **Cortado**. En la interfaz no se llaman verde, amarillo ni rojo.
- Todo número lleva unidad y va en un estilo `dato`: `55 mm`, `1.240 t`, `22:00`. Punto para los miles, coma para los decimales.
- Fechas cortas en rótulos: `SÁB 30 · 11:00`. Fechas largas en el reloj: «Sábado 30 de agosto».
- Los botones dicen lo que pasa al tocarlos: «Aprobar el plan», «Siguiente evento», «Preguntar al camionero».
- Lo que no es real se rotula donde aparece: «WhatsApp simulado», «Acopio Arteaga (ficticio)».
- Sin emoji y sin signos de exclamación, salvo dentro de un mensaje de chat simulado.

## Color

| Para | Usar | Regla |
| --- | --- | --- |
| Fondo de todo | `suelo` | App, mapa, slides y video comparten el mismo fondo. |
| Paneles y tarjetas | `suelo-1`, `suelo-2`, `suelo-3` | Un escalón por nivel. Nunca saltar dos. |
| Texto | `tinta`, `tinta-2`, `tinta-3` | Principal, apoyo, rótulo. `tinta-4` solo para deshabilitado. |
| Estado de un camino | `firme`, `dudoso`, `cortado` | Siempre con su trazo o su palabra. Nunca solo color. |
| Lluvia y agua | `lluvia`, `agua` | Son el único azul. No usar azul para enlaces, foco ni IA. |
| Acción principal | `papel` + `sobre-papel` | Un solo botón principal por vista. |
| Lo que eligió la IA | `papel` | Rieles de la ruta, cursor del reloj, tarjeta de decisión. |

- No usar `firme` para confirmar ni `cortado` para errores de la interfaz. Un botón verde se leería como «camino que se pasa».
- Sobre `papel` el texto va en `sobre-papel` o `sobre-papel-2`. Los colores de estado no alcanzan contraste ahí: mostrar el estado con el trazo y la palabra.
- El asfalto y las calles de pueblo no cambian de estado, por eso van en `asfalto` y `calle`, sin tono.

## Tipografía

Tres familias de Omnibus-Type, una fundidora argentina, con licencia SIL OFL.

- **Archivo** (`--font-texto`) para titulares y texto. Titulares en 700 u 800 con interletrado negativo: `display`, `titulo-1`, `titulo-2`, `titulo-3`. Texto en `cuerpo`, `cuerpo-fuerte` y `apoyo`.
- **Archivo Narrow** (`--font-rotulo`) para rótulos en mayúsculas y carteles del mapa: `rotulo`, `cartel`.
- **Chivo Mono** (`--font-dato`) para todo número medido: `dato-heroe`, `dato`, `dato-chico`. Si es un número con unidad, va en mono.

La jerarquía se arma con peso y color antes que con tamaño: `cuerpo-fuerte` en `tinta`, `cuerpo` en `tinta-2` y `rotulo` en `tinta-3` conviven en la misma línea. El tamaño mínimo es 12 px.

## Espaciado y densidad

La base es 4 px y solo se usan los pasos `espacio-1` a `espacio-12`. La densidad de la app es `espacio-4` (16 px) de relleno en tarjetas y paneles, y `espacio-3` (12 px) en mensajes. Agrupar lo relacionado con `espacio-2` y separar grupos con `espacio-6`.

## Profundidad y radios

- La interfaz se separa por escalones de `suelo` y líneas `huella`. No lleva sombras.
- `sombra-flotante` es solo para lo que flota sobre el mapa: leyenda, ficha, avisos y marcadores.
- Radios: `radio-chico` en chips y carteles, `radio-medio` en botones, campos y mensajes, `radio-grande` en tarjetas y marcos, `radio-pastilla` en sugerencias y etiquetas.

## La línea de piso

La firma de la marca es una línea horizontal que cuenta el estado del camino: continua mientras hay piso (`firme`), discontinua cuando está dudoso (`dudoso`) y en puntos cuando se corta (`cortado`). Los patrones son `trazo-firme`, `trazo-dudoso` y `trazo-cortado`.

Aparece en cinco lugares y en ninguno más:

1. Debajo del nombre, en la marca.
2. Como muestra en los chips de estado y en la leyenda.
3. En los tramos del mapa.
4. En el medidor de la ficha de tramo.
5. En la banda inferior de la franja de la semana.

En slides y video aparece una vez por cuadro como máximo.

## Jerarquía de la pantalla

- El mapa es el escenario: ocupa al menos el 55% del ancho y nada lo tapa salvo la leyenda, un aviso y una ficha.
- En la barra hay un solo botón principal, «Siguiente evento». Reproducir, velocidad, Hoy y Reiniciar son fantasma.
- El número que manda es «En riesgo», en `dato-heroe`. Los otros dos contadores van en `dato`.
- Cuando la IA pide una decisión aparece la tarjeta `papel` y «Siguiente evento» pasa a secundario, para que en pantalla haya un solo punto claro.

## Mapa

- Tramo de tierra: 3 px, color y trazo según el estado.
- Asfalto: 4 px en `asfalto` con borde de 8 px en `suelo`. Cartel en `asfalto` con texto `suelo`.
- Curso de agua: 2 px en `agua`.
- Ruta que eligió la IA: dos rieles `papel` a los costados del camino, que dejan ver el estado en el medio. La ruta habitual cortada lleva rieles punteados en `tinta-3`.
- No pintar una ruta con un color liso encima del camino: taparía el dato.

## Estados e interacción

- Hover: un escalón más de `suelo`. Pulsado: escala 0,97. Deshabilitado: opacidad 0,4.
- Foco: anillo sólido de 2 px en `tinta`, separado 2 px. Dentro de `papel`, en `sobre-papel`.
- Área de toque mínima: 40 px de alto para botones, 36 px para sugerencias.
- Carga de la IA: lista de pasos con el paso actual girando y un cursor `papel` al final del texto. Sin barras de progreso ni destellos.

## Movimiento

- Duraciones: 120 ms para pulsar, 200 ms para aparecer, 300 ms para un cambio de estado de tramo.
- Curva de entrada: `cubic-bezier(0.23, 1, 0.32, 1)`. No usar `ease-in`.
- Lo nuevo entra con opacidad y 6 px de desplazamiento vertical. Nada aparece desde escala 0.
- La cámara del mapa es la excepción: vuela entre 1,2 y 1,8 segundos.
- Con `prefers-reduced-motion` se conservan los fundidos y se quitan los desplazamientos.

## Slides

Lámina de 1920 × 1080 con fondo `suelo` y márgenes de 96 px. Una idea por lámina y un número por lámina.

| Elemento | Estilo | Tamaño en 1920 × 1080 |
| --- | --- | --- |
| Marca en portada | Archivo 800, interletrado -0,035em | 192 px |
| Número protagonista | Chivo Mono 600 | 240 px |
| Titular | Archivo 800 | 72 px |
| Bajada | Archivo 400 en `tinta-2` | 44 px |
| Rótulo y fuente del dato | Archivo Narrow 600 en mayúsculas, Chivo Mono 500, en `tinta-2` | 24 px |

- En una lámina el texto es `tinta` o `tinta-2`. `tinta-3` no se usa: proyectado se lava.
- El número protagonista lleva el color del dato que muestra: `lluvia` para milímetros, `cortado` para toneladas en riesgo, `firme` para toneladas que salieron. Si no es ninguno de esos, va en `tinta`.
- Toda cifra lleva su fuente abajo a la izquierda, en mono.
- Las capturas de la app van sin marco ni sombra, a sangre o con `radio-grande`.
- Nada mide menos de 24 px.

## Video

- 1920 × 1080. Grabar la app en una ventana de 1280 × 720 con escala 150%, para que el texto de 12 px se lea.
- Los cortes son secos o con fundido de 200 ms. Sin zooms con rebote ni transiciones de plantilla.
- Tercio inferior: caja `suelo-2` con `radio-grande` a 64 px del borde, con la hora en `rotulo` y una línea en titular de 48 px.
- Placa de título: fondo `suelo`, texto en `tinta`, y la línea de piso que se dibuja de izquierda a derecha en 600 ms.
- Si hay voz en off, el texto en pantalla repite solo el número y su unidad.

## Icono de marca

Una gota de lluvia cortada por dos huellas de tractor, en tres piezas: `cortado`, `dudoso` y `firme`, de arriba abajo. Los archivos y sus reglas están en `icono/README.md`.

- Favicon y fondos claros: `icono/icono-ficha.svg`. Sobre `suelo`: `icono/icono.svg`. Donde no puede haber color: las versiones de una tinta.
- Slides y video: si la herramienta no acepta SVG, usar los PNG de `icono/png/`.
- La barra de la app sigue usando el nombre con la línea de piso (componente Marca). El icono y la línea no van juntos en la misma marca.

## Iconografía

- Íconos de línea, trazo de 1,75 px, 16 px dentro de botones y 20 px sueltos, en `currentColor`. El sistema no incluye un set propio: usar Lucide y no mezclar con íconos rellenos.
- La IA no lleva destello ni varita. Se identifica con el rótulo «IA del acopio», la lista de pasos y el cursor.
- Sin emoji como ícono.

## Accesibilidad

- Cada estado se distingue por color, por trazo y por palabra. El verde es azulado y el rojo es más oscuro que el ámbar, para que no dependan del tono.
- Texto con contraste mínimo de 4,5:1 sobre el fondo que indica cada token. Bordes de control y trazos con 3:1.
- El sistema tiene un solo tema, Noche. Para una sala muy iluminada conviene subir el brillo del proyector antes que aclarar la paleta.
