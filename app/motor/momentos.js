// The moments of the simulated week. `h` is the hour index (0 = Thursday 28 August 2025, 00:00).
// `pausa` stops the clock: the AI is waiting for a decision, or it is one of the six stops of the pitch.

export const MOMENTOS = [
  {
    id: 'alerta', h: 8, pausa: true, parada: 1, dia: 'Jueves 28',
    titulo: 'Viene lluvia',
    que_pasa: 'Todo verde. La IA avisa que viene lluvia y propone adelantar lotes.',
    decision: 'aprobar_plan',
  },
  {
    id: 'avisos', h: 31, pausa: true, parada: 2, dia: 'Viernes 29',
    titulo: 'Camiones en ruta',
    que_pasa: 'Se pintan las rutas de los camiones y bajan las toneladas en riesgo. La IA manda los avisos.',
  },
  {
    id: 'replan', h: 59, pausa: false, dia: 'Sábado 30',
    titulo: 'La lluvia llegó antes',
    que_pasa: 'Empieza a llover un día antes de lo fuerte del pronóstico. La IA replanifica sola.',
  },
  {
    id: 'corte', h: 62, pausa: true, parada: 3, dia: 'Sábado 30',
    titulo: 'Primer corte y ruta alternativa',
    que_pasa: 'Se corta un tramo de una ruta habitual. La IA lo muestra, explica por qué y manda los camiones por otra ruta.',
  },
  {
    id: 'camionero', h: 65, pausa: true, parada: 4, dia: 'Sábado 30',
    titulo: 'Pregunta al camionero',
    que_pasa: 'Un camión tiene que pasar por un tramo amarillo. La IA le pregunta al camionero y la respuesta cambia el color.',
    decision: 'respuesta_camionero',
  },
  {
    id: 'embolsar', h: 71, pausa: false, dia: 'Sábado 30',
    titulo: 'Sin salida: conviene embolsar',
    que_pasa: 'Los lotes se quedan sin salida. La IA avisa a los productores que conviene embolsar.',
  },
  {
    id: 'reapertura', h: 103, pausa: true, parada: 5, dia: 'Lunes 1',
    titulo: 'Dejó de llover',
    que_pasa: 'Los caminos reabren escalonados. La IA programa los lotes pendientes y muestra el camino que más va a tardar.',
  },
  {
    id: 'balance', h: 186, pausa: true, parada: 6, dia: 'Jueves 4',
    titulo: 'Balance de la semana',
    que_pasa: 'Queda algún cruce de agua cerrado. La IA muestra el contador sin plan y con plan.',
  },
  {
    id: 'hoy', h: null, pausa: true, parada: 7, dia: 'Hoy',
    titulo: '¿Hay piso hoy?',
    que_pasa: 'El mapa salta a la fecha actual con el pronóstico en vivo.',
  },
];
