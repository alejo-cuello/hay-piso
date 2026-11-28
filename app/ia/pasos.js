// What the system did behind each proactive message, as a short checklist shown above the text.
// It is built from the same facts the message uses, so it always matches what really ran.
import { esTierra } from '../motor/semaforo.js';

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

export const PASOS = {
  alerta: (c, h) => [
    `Leí el pronóstico de hoy en las ${c.mundo.celdas.length} celdas de clima de la zona`,
    `Corrí el semáforo sobre ${c.mundo.tramos.filter((t) => esTierra(t.clase)).length.toLocaleString('es-AR')} tramos de tierra con ese pronóstico`,
    `Calculé cuándo se corta la ruta de cada uno de los ${h.lotes} lotes`,
    `Proyecté la semana a ritmo normal y con los ${h.con_el_plan.camiones} camiones`,
  ],
  avisos: (c, h) => (h.plan_aprobado
    ? [
      `Asigné lote y ruta a los ${h.camiones_en_ruta} camiones que salen hoy`,
      `Le escribí a cada camionero su lote y su ruta (${c.mundo.flota.length} mensajes)`,
      `Le escribí a ${plural(h.lotes_de_hoy.length, 'productor', 'productores')} con camiones en camino`,
    ]
    : [`Despaché a ritmo normal: ${h.camiones_en_ruta} camiones`, `Le escribí a cada camionero (${c.mundo.flota.length} mensajes)`]),
  replan: (c, h) => (h.plan_aprobado
    ? [
      'Detecté lluvia antes de lo previsto',
      `Rehice el pronóstico: ${h.previsto_48h_mm} mm en las próximas 12 horas`,
      'Recalculé cuándo se corta cada ruta',
      `Reordené el despacho: cambia para ${h.lotes_que_cambian} lotes`,
      `Avisé a los ${c.mundo.flota.length} camioneros y a ${plural(h.conviene_embolsar.length, 'productor', 'productores')}`,
    ]
    : ['Detecté lluvia antes de lo previsto', 'Recalculé cuándo se corta cada ruta']),
  corte: (c, h) => (h.sin_cortes_en_rutas
    ? ['Revisé la ruta habitual de cada lote: ninguna cortada']
    : [
      `Detecté un tramo cortado en la ruta habitual al lote de ${h.lote}`,
      'Abrí en el mapa la cuenta de agua de ese tramo',
      h.ruta_alternativa_km ? `Encontré otra ruta sin tramos cortados: ${String(h.ruta_alternativa_km).replace('.', ',')} km` : 'Busqué otra ruta: no hay',
      h.camiones_en_ese_lote.length ? `Le avisé a ${plural(h.camiones_en_ese_lote.length, 'camionero', 'camioneros')} de ese lote` : null,
    ]),
  camionero: (c, h) => (h.sin_tramos_dudosos_en_ruta
    ? ['Revisé los tramos amarillos en las rutas en uso: ninguno']
    : ['Revisé los tramos amarillos en las rutas en uso', 'Elegí el que está más cerca de cortarse', `Le pregunté a ${h.chofer}, que está en ese camino`]),
  embolsar: (c, h) => [
    `Revisé la salida de los ${c.mundo.lotes.length} lotes: ${h.lotes_sin_salida} sin salida`,
    'Calculé cuándo reabre cada camino',
    h.lotes_sin_salida ? `Le escribí a ${plural(h.lotes_sin_salida, 'productor', 'productores')} sin salida` : null,
  ],
  reapertura: (c, h) => [
    'Confirmé con el pronóstico de hoy que dejó de llover',
    `Recalculé las salidas: ${plural(h.lotes_con_salida, 'lote ya puede', 'lotes ya pueden')} salir`,
    'Programé los lotes pendientes por urgencia',
    'Le escribí a cada camionero y a cada productor pendiente',
    h.camino_que_mas_tarda ? 'Marqué en el mapa el camino que más va a tardar' : null,
  ],
  balance: (c, h) => [
    'Corrí la misma semana sin el plan',
    'Comparé toneladas a tiempo, embolsadas y en riesgo',
    h.ultimo_camino_en_reabrir ? 'Marqué en el mapa un camino que sigue cortado' : null,
  ],
  hoy: (c, h) => [
    h.en_vivo ? `Consulté el pronóstico en vivo para las ${c.mundo.celdas.length} celdas` : 'No pude consultar el pronóstico en vivo: usé el último guardado',
    h.caminos_de_tierra_pct ? 'Corrí el mismo semáforo con los últimos 7 días y los próximos 7' : null,
  ],
};

export const PASOS_RESPUESTA = {
  aprobar_plan: (c, aprobado) => (aprobado
    ? [`Activé el plan con los ${c.mundo.flota.length} camiones`, `Ordené los ${c.mundo.lotes.length} lotes por urgencia`, `Les avisé el cambio a los ${c.mundo.flota.length} camioneros`]
    : []),
  respuesta_camionero: (c, pasa) => [`Marqué el tramo en ${pasa ? 'verde' : 'rojo'}`, 'Recalculé las rutas y el plan', 'Guardé la respuesta en el historial del tramo'],
};

export const pasosDe = (id, control, hechos) => (PASOS[id]?.(control, hechos) ?? []).filter(Boolean);
