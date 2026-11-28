// Step 6. Dispatch plan and counters: the week without plan and with plan, and the moments of the week.
import { leerJson, escribirJson } from './lib/io.mjs';
import { Mundo, datosDesdeArchivos } from '../app/motor/mundo.js';
import { PLAN, correrSemana, proyectar, compararPlanes, estadoInicial, paso, contadores } from '../app/motor/plan.js';
import { PARAMETROS } from '../app/motor/parametros.js';
import { MOMENTOS } from '../app/motor/momentos.js';

function crearMundo(alterar) {
  const datos = datosDesdeArchivos({
    tramosGeojson: leerJson('data/tramos.geojson'),
    clima: leerJson('data/clima.json'),
    pronosticos: leerJson('data/pronosticos.json'),
    lotes: leerJson('data/lotes.json'),
  });
  if (alterar) alterar(datos);
  return new Mundo(datos, PARAMETROS);
}

const mundo = crearMundo();
const hora = (h) => (h === null || h === undefined ? '-' : mundo.horas[h].slice(5).replace('T', ' '));
const linea = (ok, txt) => console.log(`[${ok ? 'OK' : 'FALLA'}] ${txt}`);
const total = mundo.lotes.reduce((s, l) => s + l.toneladas, 0);

const sinPlan = correrSemana(mundo, { conPlan: false });
const conPlan = correrSemana(mundo, { conPlan: true });

console.log(`total inicial: ${total} t en ${mundo.lotes.length} lotes | flota: ${mundo.flota.length} camiones de ${PLAN.capacidadT} t`);
console.log(`lluvia: empieza ${hora(mundo.inicioLluvia)}, termina ${hora(mundo.finLluvia)}, anclas de lluvia en curso: ${mundo.anclasLluvia().map(hora).join(', ')}`);
const fila = (nombre, r) => {
  const c = r.final.cont;
  return { escenario: nombre, 'a tiempo': c.aTiempo, embolsadas: c.bolsa + (c.entregado + c.viaje - c.aTiempo) - (c.riesgo - c.campo) , 'en riesgo': c.riesgo, 'retiradas despues': c.despues, 'quedan en campo': c.campo + c.bolsa, total: c.total, viajes: r.final.est.viajes.length };
};
// Balance at the end of the storm: delivered in time + bagged + at risk = total.
const balance = (r) => {
  const c = r.historia[mundo.finLluvia].cont;
  return { a_tiempo: c.aTiempo, embolsadas: c.bolsa, en_riesgo: c.riesgo, total: c.aTiempo + c.bolsa + c.riesgo };
};
const bSin = balance(sinPlan);
const bCon = balance(conPlan);
console.table({ 'sin plan': bSin, 'con plan': bCon });
console.table([fila('sin plan', sinPlan), fila('con plan', conPlan)].map(({ embolsadas, ...f }) => f));

console.log('Toneladas por hora clave (en campo sin proteccion / embolsadas / entregadas):');
console.table([8, 31, 45, 59, 62, 68, 72, 96, 120, 144, 168, 191].map((h) => {
  const a = sinPlan.historia[h].cont;
  const b = conPlan.historia[h].cont;
  return { hora: hora(h), 'sin plan': `${a.campo} / ${a.bolsa} / ${a.entregado + a.viaje}`, 'con plan': `${b.campo} / ${b.bolsa} / ${b.entregado + b.viaje}`, 'sin salida (con plan)': b.sin_salida };
}));

// ---- Condition 1: the Thursday proposal uses only that day's forecast.
const hAp = PLAN.horaAprobacion;
const propuesta = proyectar(mundo, conPlan.historia[hAp - 1].est, hAp - 1, mundo.vistaDia(0), { conPlan: true, aprobacion: hAp });
// Same proposal in a world where it never rained after Thursday: it must not change.
const mundoSeco = crearMundo((d) => d.clima.celdas.forEach((c) => (c.lluvia = c.lluvia.map((v, i) => (i >= 24 ? 0 : v)))));
const conPlanSeco = correrSemana(mundoSeco, { conPlan: true }, hAp - 1);
const propuestaSeca = proyectar(mundoSeco, conPlanSeco.historia[hAp - 1].est, hAp - 1, mundoSeco.vistaDia(0), { conPlan: true, aprobacion: hAp });
const igual = JSON.stringify(propuesta) === JSON.stringify(propuestaSeca);
console.log('Propuesta del jueves 28 a las 08:00 (con el pronostico del jueves):');
console.table(propuesta.map((p) => ({ lote: p.lote, productor: p.productor, silo: p.silobolsa ? 'si' : 'no', 'en campo': p.en_campo, saca: p.saca_t, queda: p.queda_t, accion: p.accion, dias: p.dias.join(','), 'corte previsto': hora(p.corte_previsto) })));
linea(igual, 'la propuesta del jueves es identica en un mundo donde despues no llovio: usa solo el pronostico de ese dia');

// ---- Condition 2: when the rain arrives on Saturday at 11:00 the plan changes for at least one lot.
const hLl = mundo.inicioLluvia;
const estSab = conPlan.historia[hLl - 1].est;
const planAntes = proyectar(mundo, estSab, hLl - 1, mundo.vistaDia(mundo.dia(hLl)), { conPlan: true, aprobacion: hAp });
const planDespues = proyectar(mundo, estSab, hLl - 1, mundo.vistaEnCurso(hLl), { conPlan: true, aprobacion: hAp });
const cambios = compararPlanes(planAntes, planDespues);
console.log(`Replanificacion del ${hora(hLl)}:`);
console.table(cambios.map((c) => ({ lote: c.lote, productor: c.productor, antes: `${c.antes.accion} ${c.antes.saca_t} t (dias ${c.antes.dias.join(',')}), corte ${hora(c.antes.corte_previsto)}`, despues: `${c.despues.accion} ${c.despues.saca_t} t (dias ${c.despues.dias.join(',')}), corte ${hora(c.despues.corte_previsto)}` })));
linea(hLl === 59 && cambios.length >= 1, `la lluvia llega ${hora(hLl)} y el plan cambia para ${cambios.length} lotes (pide al menos 1)`);

// ---- Condition 3 and 4: tonnes at risk and closed accounts.
linea(bCon.en_riesgo <= bSin.en_riesgo / 2, `toneladas en riesgo: ${bSin.en_riesgo} sin plan, ${bCon.en_riesgo} con plan (${Math.round((1 - bCon.en_riesgo / bSin.en_riesgo) * 100)}% menos; pide la mitad)`);
const cierra = [sinPlan, conPlan].every((r) => r.historia.every((x) => x.cont.total === total)) && bSin.total === total && bCon.total === total;
linea(cierra, `las cuentas cierran en las 192 horas de los dos escenarios: salio + quedo = ${total} t`);

// ---- Plan real, lot by lot.
console.table(mundo.lotes.map((l, i) => {
  const a = sinPlan.historia[mundo.finLluvia].est.lotes[i];
  const b = conPlan.historia[mundo.finLluvia].est.lotes[i];
  const fin = conPlan.final.est.lotes[i];
  return { lote: l.id, productor: l.productor, t: l.toneladas, silo: l.silobolsa ? 'si' : 'no', 'sin plan a tiempo': a.aTiempo, 'sin plan riesgo': a.riesgo, 'con plan a tiempo': b.aTiempo, 'con plan bolsa': b.bolsa, 'con plan riesgo': b.riesgo, 'entregado al final': fin.entregado };
}));
const alt = conPlan.final.est.viajes.filter((v) => v.alternativa && v.sale < mundo.finLluvia);
const am = conPlan.final.est.viajes.filter((v) => v.amarillos.length);
console.log(`viajes con plan: ${conPlan.final.est.viajes.length} | por ruta alternativa durante el temporal: ${alt.length} (${[...new Set(alt.map((v) => v.lote))].join(', ')}) | por tramos amarillos: ${am.length}`);

// ---- Moments of the week
const resultados = {
  total_t: total,
  sin_plan: { ...bSin, retiradas_despues: sinPlan.final.cont.despues, quedan_en_campo: sinPlan.final.cont.campo + sinPlan.final.cont.bolsa },
  con_plan: { ...bCon, retiradas_despues: conPlan.final.cont.despues, quedan_en_campo: conPlan.final.cont.campo + conPlan.final.cont.bolsa },
};
escribirJson('data/eventos.json', {
  descripcion: 'Moments of the simulated week with their simulated hour (index into data/clima.json hours), and the result of the two scenarios.',
  semana: { desde: mundo.horas[0], hasta: mundo.horas.at(-1), horas: mundo.n },
  lluvia: { empieza: mundo.horas[mundo.inicioLluvia], termina: mundo.horas[mundo.finLluvia] },
  momentos: MOMENTOS.map((m) => ({ ...m, hora: m.h === null ? null : mundo.horas[m.h] })),
  parametros_plan: PLAN,
  resultados,
  propuesta_jueves: propuesta,
  cambios_sabado: cambios,
}, { compacto: false });
console.log('momentos:', MOMENTOS.map((m) => `${m.id}@${hora(m.h)}`).join(' | '));
