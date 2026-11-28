# Gamas de colores para ¿Hay piso?

Este documento reúne las paletas **2. Verde campo** y **4. Terracota**, propuestas para la interfaz de monitoreo de caminos rurales y logística agropecuaria.

## 2. Verde campo

Paleta oscura, asociada a la naturaleza y al entorno agropecuario.

| Uso | RGB | HEX |
|---|---:|---|
| Fondo | `16, 45, 36` | `#102D24` |
| Paneles | `25, 73, 54` | `#194936` |
| Color primario | `36, 134, 90` | `#24865A` |
| Color secundario | `101, 184, 138` | `#65B88A` |
| Texto | `229, 243, 233` | `#E5F3E9` |

## 4. Terracota

Paleta clara y cálida, con texto oscuro para mantener la legibilidad.

| Uso | RGB | HEX |
|---|---:|---|
| Fondo | `245, 239, 230` | `#F5EFE6` |
| Paneles | `232, 216, 197` | `#E8D8C5` |
| Color primario | `169, 87, 42` | `#A9572A` |
| Color secundario | `215, 139, 80` | `#D78B50` |
| Texto | `39, 52, 67` | `#273443` |

## Colores semánticos de transitabilidad

Mantener estos colores constantes en ambas paletas para que el significado de los estados no cambie.

| Estado | RGB | HEX |
|---|---:|---|
| Transitable | `34, 197, 94` | `#22C55E` |
| Dudoso / Precaución | `245, 158, 11` | `#F59E0B` |
| Cortado / Intransitable | `239, 68, 68` | `#EF4444` |
| Sin información | `148, 163, 184` | `#94A3B8` |

## Criterios de aplicación

- Usar el color de fondo para la superficie principal de la aplicación.
- Usar el color de paneles para tarjetas, barras laterales y contenedores.
- Reservar los colores primario y secundario para acciones, selección y elementos destacados.
- Mantener suficiente contraste entre texto y fondo.
- No utilizar los colores de la identidad visual para reemplazar los colores semánticos de transitabilidad.
- Acompañar los estados de los caminos con etiquetas o iconos; no depender únicamente del color.
