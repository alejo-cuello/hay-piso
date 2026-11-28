// State summary sent to the language model with every request. The model answers from this:
// it never computes colours, routes or priorities by itself.
import { DIAS, estadoLotes, prioridades, resumenClima, consultarSalida, tramoDudoso, tramoCortadoRelevante } from '../motor/consultas.js';

export function contextoIA(control) {
  const { mundo, h, estado: est } = control;
  const r = mundo.resumenColores(h);
  const c = control.contadores;
  const sin = control.contadoresSinPlan;
  const hoy = Math.floor(h / 24);
  const lotes = estadoLotes(mundo, est, h);

  // Per lot and per remaining day: tonnes that could leave, so "can I take X from Y on Z?" needs no extra call.
  const salidaPorDia = {};
  mundo.lotes.forEach((lote, i) => {
    if (est.lotes[i].campo + est.lotes[i].bolsa <= 0) return;
    // One short sentence per day: the context is sent with every question, so its size is latency.
    const filas = {};
    for (let d = hoy; d < 8; d++) {
      const s = consultarSalida(mundo, est, h, lote.id, 99999, d);
      if (s.motivo === `El ${DIAS[d]} ya pasó.`) continue;
      filas[DIAS[d]] = s.toneladas_posibles
        ? `hasta ${s.toneladas_posibles} t, ${s.ventana}, ruta de ${s.ruta_km} km${s.por_alternativa ? ' por alternativa' : ''}${s.tramos_amarillos ? `, ${s.tramos_amarillos} tramos amarillos` : ''}${s.basado_en === 'pronóstico' ? ' (según pronóstico)' : ''}`
        : `sin salida${s.reapertura_prevista ? `, reabre ${s.reapertura_prevista}` : ''}`;
    }
    salidaPorDia[`${lote.id} ${lote.productor}`] = filas;
  });
  // Empty, false and null fields say nothing: dropping them roughly halves the lot table.
  const compacto = (o) => Object.fromEntries(Object.entries(o).filter(([k, v]) => v !== null && v !== false && v !== 0 && !(Array.isArray(v) && !v.length) && k !== 'direccion' && k !== 'ruta_habitual_km'));

  const dudoso = tramoDudoso(mundo, est, h);
  const cortado = tramoCortadoRelevante(mundo, est, h);
  let seleccion = null;
  if (control.seleccion?.tipo === 'tramo') {
    const e = mundo.explicar(control.seleccion.k, h);
    seleccion = { tipo: 'tramo', ...e };
  } else if (control.seleccion?.tipo === 'lote') {
    seleccion = { tipo: 'lote', ...lotes.find((l) => l.id === control.seleccion.id) };
  }

  return {
    reloj: { dia: DIAS[hoy], hora: `${String(h % 24).padStart(2, '0')}:00`, hora_indice: h },
    plan_aprobado: control.planAprobado,
    clima: resumenClima(mundo, h),
    caminos_de_tierra_pct: { verde: Math.round(r.verde), amarillo: Math.round(r.amarillo), rojo: Math.round(r.rojo) },
    contadores_t: {
      en_riesgo_en_el_campo: c.campo, embolsadas: c.bolsa, en_camiones: c.viaje, entregadas: c.entregado, total: c.total,
      sin_plan_a_esta_hora: { en_riesgo_en_el_campo: sin.campo, entregadas: sin.entregado + sin.viaje },
    },
    lotes: lotes.map((l) => ({ ...compacto(l), silobolsa: l.silobolsa, tiene_salida: l.tiene_salida, en_campo: l.en_campo })),
    prioridades: prioridades(mundo, est, h).map((p) => `${p.puesto}. ${p.lote} ${p.productor}: ${p.motivo}`),
    salida_por_dia: salidaPorDia,
    camiones: est.camiones.map((x) => {
      const f = mundo.flota.find((y) => y.id === x.id);
      return x.viaje
        ? { id: x.id, chofer: f.chofer, lote: x.viaje.lote, productor: mundo.lotes[x.viaje.i].productor, vuelve: `${String(x.viaje.vuelve % 24).padStart(2, '0')}:00`, ruta_km: Math.round(x.viaje.km * 10) / 10, por_alternativa: x.viaje.alternativa, tramos_amarillos: x.viaje.amarillos.length }
        : { id: x.id, chofer: f.chofer, lote: null };
    }),
    tramo_amarillo_mas_dudoso_en_ruta: dudoso ? { tramo: dudoso.explicacion.id, camion: dudoso.camion, lote: dudoso.lote, agua_retenida_mm: dudoso.explicacion.agua_retenida_mm, se_corta_con_mm: dudoso.explicacion.umbral_corte_mm } : null,
    corte_mas_relevante: cortado ? { ...mundo.explicar(cortado.k, h), lote: cortado.lote.id, productor: cortado.lote.productor } : null,
    seleccion_en_el_mapa: seleccion,
    reportes_de_camioneros: mundo.reportes.map((x) => ({ tramo: mundo.tramos[x.k].id, chofer: x.chofer ?? null, pasa: x.pasa, desde: mundo.horas[x.desde] })),
  };
}
