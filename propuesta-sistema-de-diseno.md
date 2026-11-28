# Propuesta: aplicar el sistema de diseño sin deshacer los cambios

Estado: aceptada con las recomendaciones. Etapas 1 y 2 aplicadas en la rama `sistema-de-diseno`; faltan de la 3 a la 7.

## Por qué

La receta actualizada (`hay-piso-main/receta/RECETA.md`) declara el sistema de diseño **obligatorio**: la regla 6 y la sección 12 piden que todo el aspecto salga de `design-system/`, sin colores, letras, espaciados ni radios escritos a mano. Hoy nuestra app no usa nada de esa carpeta.

## Idea central

**El sistema define el aspecto; nuestros cambios definen dónde están las cosas y cómo se comportan.** Se cambian colores, tipografías, trazos e iconos, y se mantiene lo que pediste:

| Se mantiene | |
| --- | --- |
| Paneles | WhatsApp abierto a la izquierda; franja y chat cerrados al cargar |
| Chat | Ventana flotante, se llama Silo, se abre con "Gestión" y solo cuando necesita una respuesta |
| Demo | Botón flotante y caja propia: fecha dd/mm, hora, orden de botones, ícono de velocidad, "Pausar" solo en marcha |
| Toneladas | Ventana "Balance" con explicación y detalle por lote |
| Franja | Hoy y 2 días siguientes, hasta 7 |
| Mapa | Satélite por defecto, 5 km alrededor de Arteaga, sin leyenda |

## Qué cambia a la vista

| Elemento | Hoy | Con el sistema |
| --- | --- | --- |
| Fondos y paneles | Azul oscuro | Tierra oscura (`suelo`, `suelo-1` a `suelo-3`) |
| Tipografías | Las del sistema operativo | Archivo, Archivo Narrow y Chivo Mono (números) |
| Estados del camino | Solo color | Color **y trazo**: continuo, discontinuo y punteado |
| Botón principal | Verde | Claro (`papel`), uno solo por pantalla |
| Marca | Tres luces de semáforo | "¿Hay piso?" con la línea de piso |
| Icono de la pestaña | Tres puntos | Gota cortada por dos huellas |
| Teléfonos | Colores de WhatsApp | Neutros del sistema, con "WhatsApp simulado" |
| Ruta elegida | Línea de color sobre el camino | Dos rieles claros que dejan ver el estado |
| Pedido de decisión | Botones dentro del mensaje | Tarjeta clara; "Siguiente evento" pasa a secundario |
| Franja | La lluvia sube desde abajo | La lluvia cae desde arriba y el estado queda abajo |
| "En riesgo" | Igual que los otros | Número grande dentro de "Balance" |

El trazo importa más que antes: sin leyenda, ayuda a distinguir los estados sin depender solo del color.

## Choques que tenés que decidir

Son los puntos donde el sistema o la receta contradicen algo que pediste.

| # | Choque | Opciones | Recomendación |
| --- | --- | --- | --- |
| 1 | **"Demo" rojo.** El sistema no admite botones rojos ni verdes: esos colores significan estados de camino. | A) Dejarlo rojo como excepción. B) Hacerlo neutro. | **A**, porque lo pediste así. Con un rojo propio, distinto del de "Cortado", anotado como excepción. |
| 2 | **"Gestión".** Tiene degradado verde, destellos, flotación y ondas. El sistema pide sin verde ni destellos para la IA. | A) Dejarlo como está. B) Botón claro-oscuro del sistema, sin destello, con un aviso animado solo cuando hay mensajes sin leer. | **B.** Mantiene lugar, tamaño, nombre y contador, y sigue llamando la atención cuando hace falta. Reemplaza el destello por el icono de gota. |
| 3 | **Nombre de la IA.** La guía la rotula "IA del acopio". | A) Usar "Silo". B) Volver al nombre de la guía. | **A.** Es solo texto; el resto del componente se aplica igual. |
| 4 | **Satélite.** La receta lo excluye y el sistema pide el mismo fondo oscuro en todo. | A) Mantenerlo por defecto. B) Volver al mapa oscuro por defecto. | **A**, midiendo el contraste. Si los estados no se leen bien sobre la imagen, se atenúa más o se refuerza el borde. |
| 5 | **Barra y leyenda.** La receta pide contadores en la barra y leyenda sobre el mapa. | A) Mantener "Balance" sin leyenda. B) Restaurarlos. | **A.** Conviene saber que la app seguirá apartándose de la receta en estos puntos. |
| 6 | **Fecha del reloj.** La guía pide fecha larga y vos pediste dd/mm. | A) dd/mm. B) Fecha larga. | **A.** |

Con las recomendaciones, la app cumple el aspecto del sistema salvo en "Demo", el satélite y la fecha, además de las diferencias de contenido del punto 5.

## Plan por etapas

Cada etapa deja la app funcionando y se puede revisar por separado.

| Etapa | Qué incluye | Archivos principales | Tamaño | Riesgo |
| --- | --- | --- | --- | --- |
| **1. Base** | Copiar tokens, estilos, fuentes e iconos a `app/design-system/`. Servir `.woff2`. Apuntar nuestras variables actuales a los tokens. | `server.mjs`, `index.html`, `estilos.css` | Chico | Bajo |
| **2. Marca e iconos** | Línea de piso en la barra y en la carga, icono de pestaña y de pantalla de inicio. | `index.html`, `estilos.css` | Chico | Bajo |
| **3. Controles y ventanas** | Botones, caja Demo, "Balance", chat de Silo, mensajes, campo de texto, tarjeta de decisión, "Gestión". | `index.html`, `estilos.css`, `ui/panel.js`, `ui/balance.js`, `ui/desplegables.js` | Grande | Medio |
| **4. Mapa** | Tres capas por trazo, rieles de la ruta, marcadores, ficha de tramo y vista satelital. | `ui/mapa.js`, `ui/satelite.js`, `main.js` | Grande | **Alto** |
| **5. Franja** | Lluvia desde arriba, banda de piso y cursor claro, conservando el selector de días y el modo "Hoy". | `ui/franja.js` | Mediano | Medio |
| **6. Teléfonos** | Neutros del sistema, respetando la cola de mensajes. | `ui/chats.js`, `estilos.css` | Mediano | Bajo |
| **7. Cierre** | Quitar valores escritos a mano, subir textos menores a 12 px y ajustar el celular. | Todos los de estilo | Mediano | Medio |

**Magnitud del trabajo, medida en el código actual:** `estilos.css` tiene 116 colores en hexadecimal (61 distintos), 32 `rgba()` y 34 tamaños de letra menores de 12 px, el mínimo del sistema. Además hay colores escritos en `ui/mapa.js`, `ui/chats.js`, `ui/franja.js` y `ui/satelite.js`.

**No cambia:** el motor (`app/motor/`), las reglas, los datos ni los textos de respaldo.

## Riesgos y cómo cuidarlos

- **Trazos en el mapa.** MapLibre no permite que el patrón dependa del estado. La receta pide tres capas con la opacidad atada al estado de cada tramo. Hay 3.361 tramos de tierra: hay que medir que el reloj siga fluido.
- **Trazos sobre satélite.** El sistema no está pensado para fondo de imagen. El punteado de "Cortado" puede perderse: se prueba de cerca (5 km) y con toda la zona.
- **Tipografías más anchas o altas.** Pueden desacomodar la caja Demo, "Gestión" (117 px) y el celular. Se revisan los mismos tamaños de pantalla que hasta ahora.
- **Estilos que se pisan.** Los de los componentes dependen de la clase `hp` y de nombres `hp-*`. Conviene migrar componente por componente y borrar la regla vieja en el mismo paso.
- **Licencia de las fuentes.** La guía dice que son SIL OFL, pero la carpeta no trae el texto de la licencia. Como tu repositorio es público, antes de subirlas hay que sumar la licencia de cada familia.
- **Despliegue.** Los archivos van dentro de `app/` porque es lo que sirve el servidor y lo que copia el `Dockerfile`.

## Cómo se verifica cada etapa

1. Las 7 pruebas del motor (`node --test tests/motor.test.mjs`).
2. Las comprobaciones en Chrome de lo que ya pediste: paneles, Demo, Balance, franja, satélite y vista inicial, en escritorio y celular.
3. Contraste de los textos: 4,5:1 como mínimo. En bordes y trazos, 3:1.
4. Capturas antes y después para que las apruebes.
5. Al final, una búsqueda de colores y tamaños escritos a mano fuera de las excepciones anotadas.

## Fuera de esta propuesta

- Las láminas y el video del pitch (la guía tiene secciones propias). Se pueden hacer después.
- Las maquetas `hay-piso.html`, `hay-piso-verde-campo.html` y `hay-piso-terracota.html`. Las paletas Verde campo y Terracota no forman parte del sistema, que tiene un solo tema.

## Cómo seguir

1. Decidí los seis choques, o aceptá las recomendaciones.
2. Se trabaja en una rama nueva, `sistema-de-diseno`, con un commit por etapa.
3. Primero las etapas 1 y 2: muestran el nuevo aspecto con poco riesgo. Después de verlas, decidís si se sigue.

**Si el tiempo antes del pitch es poco:** hacer solo las etapas 1 y 2. El cambio se nota y casi no toca el comportamiento, aunque la app todavía no cumpliría la regla 6.
