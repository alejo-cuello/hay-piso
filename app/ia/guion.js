// What the AI does at each moment of the week. Every number comes from the engine at that hour.
// Each entry returns: hechos (facts, also sent to the language model), texto (fallback text shown when the
// model does not answer in time), acciones (camera and messages, always the same) and an optional decision.
import { proyectar, compararPlanes, correrSemana, urgencias, PLAN } from '../motor/plan.js';
import { ROJO } from '../motor/semaforo.js';
import { DIAS, numero, fechaHora, estadoLotes, tramoCortadoRelevante, tramoDudoso, tramoMasLento, resumenClima } from '../motor/consultas.js';
import { mensajePlanPara, mensajeProductor, nombreTramo } from './acciones.js';

const lista = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`);
const hhmm = (h) => `${String(h % 24).padStart(2, '0')}:00`;
const suma = (xs, f) => xs.reduce((s, x) => s + f(x), 0);
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

function previsto(mundo, dia) {
  const d = mundo.pronosticos.emisiones[mundo.dias[dia]].dias;
  return Object.fromEntries(Object.entries(d).map(([fecha, mm]) => [DIAS[mundo.dias.indexOf(fecha)], mm]));
}

export const GUION = {
  alerta(control) {
    const { mundo, h } = control;
    const est = control.semana.historia[h - 1].est;
    const vista = mundo.vistaDia(0);
    const p = previsto(mundo, 0);
    const sab = p['sábado 30'];
    const dom = p['domingo 31'];
    const propuesta = proyectar(mundo, est, h - 1, vista, { conPlan: true, aprobacion: h });
    const normal = proyectar(mundo, est, h - 1, vista, { conPlan: false });
    const enCampo = suma(est.lotes, (e) => e.campo);
    const sacaPlan = suma(propuesta, (x) => x.saca_t);
    const sacaNormal = suma(normal, (x) => x.saca_t);
    const cortes = propuesta.map((x) => x.corte_previsto).filter((x) => x !== null);
    const primerCorte = Math.min(...cortes);
    const hechos = {
      pronostico_del_jueves_mm: { sabado: sab, domingo: dom, fin_de_semana: Math.round((sab + dom) * 10) / 10 },
      umbral_de_corte_mm: mundo.P.umbralRojo,
      primer_corte_previsto: fechaHora(primerCorte),
      toneladas_en_el_campo: enCampo,
      lotes: mundo.lotes.length,
      a_ritmo_normal: { salen_antes_del_corte_t: sacaNormal, quedan_en_riesgo_t: enCampo - sacaNormal },
      con_el_plan: { camiones: mundo.flota.length, salen_antes_del_corte_t: sacaPlan, quedan_t: enCampo - sacaPlan },
    };
    return {
      hechos,
      texto: `Viene lluvia. El pronóstico de hoy da ${numero(sab + dom)} mm para el fin de semana: ${numero(sab)} el sábado y ${numero(dom)} el domingo. Con unos ${mundo.P.umbralRojo} mm los caminos de tierra se cortan: calculo los primeros cortes para el ${fechaHora(primerCorte)}.\n\nHay ${numero(enCampo)} t en ${mundo.lotes.length} lotes. A ritmo normal salen ${numero(sacaNormal)} t antes del corte y ${numero(enCampo - sacaNormal)} quedan en riesgo.\n\nPropongo adelantar: los ${mundo.flota.length} camiones desde ahora, primero lo que no tiene silobolsa y lo que se corta antes. Así salen ${numero(sacaPlan)} t. ¿Lo apruebo?`,
      acciones: (ui) => ui.mapa.enfocarZona(),
      decision: {
        tipo: 'aprobar_plan',
        porDefecto: true,
        opciones: [{ valor: true, etiqueta: 'Aprobar el plan', principal: true }, { valor: false, etiqueta: 'Seguir a ritmo normal' }],
        alResolver(valor, ui) {
          control.aprobarPlan(valor);
          if (!valor) return { texto: 'Seguimos a ritmo normal: 6 camiones y el programa de la semana. Te aviso si cambia el pronóstico.' };
          ui.chats.enviar('camionero', { a: 'todos', texto: (c) => `${c.nombre}, cambio de plan: viene lluvia fuerte el fin de semana y adelantamos lotes. Desde ahora salimos los ${mundo.flota.length}. En un rato te mando tu lote y tu ruta.` });
          return { texto: `Plan aprobado. Los ${mundo.flota.length} camiones salen ahora.` };
        },
      },
    };
  },

  avisos(control) {
    const { mundo, h, estado: est } = control;
    const cont = control.contadores;
    const sin = control.contadoresSinPlan;
    const lotes = estadoLotes(mundo, est, h);
    const hoy = lotes.filter((l) => l.camiones.length);
    const salieron = cont.entregado + cont.viaje;
    const salieronSin = sin.entregado + sin.viaje;
    const hechos = {
      plan_aprobado: control.planAprobado,
      camiones_en_ruta: est.camiones.filter((c) => c.viaje).length,
      lotes_de_hoy: hoy.map((l) => ({ productor: l.productor, camiones: l.camiones.length, ruta_km: l.ruta_km })),
      ya_salieron_t: salieron,
      a_ritmo_normal_habrian_salido_t: salieronSin,
      quedan_en_el_campo_t: cont.campo,
      a_ritmo_normal_quedarian_t: sin.campo,
    };
    const base = control.planAprobado
      ? `Le escribí a cada uno: a los ${mundo.flota.length} camioneros, su lote y su ruta de hoy; a los productores con camiones en camino, cuántos van y cuánto queda. Están en los dos WhatsApp de la izquierda.\n\nHoy salen ${lista(hoy.map((l) => l.productor))}. Ya salieron ${numero(salieron)} t; a ritmo normal habrían salido ${numero(salieronSin)}. En el campo quedan ${numero(cont.campo)} t en riesgo, contra ${numero(sin.campo)} sin el plan.`
      : `Seguimos a ritmo normal: hoy salen ${lista(hoy.map((l) => l.productor))} con ${hechos.camiones_en_ruta} camiones. Ya salieron ${numero(salieron)} t y quedan ${numero(cont.campo)} en el campo. La lluvia fuerte sigue prevista para el domingo.`;
    return {
      hechos,
      texto: base,
      acciones(ui) {
        ui.mapa.enfocarRutasActivas();
        ui.chats.enviar('camionero', { a: 'todos', texto: (c) => mensajePlanPara(control, c.id) });
        for (const l of hoy) ui.chats.enviar('productor', { a: l.id, texto: mensajeProductor(control, mundo.lotes.find((x) => x.id === l.id)) });
      },
    };
  },

  replan(control) {
    const { mundo, h } = control;
    const est = control.semana.historia[h - 1].est;
    const cfg = { conPlan: control.planAprobado, aprobacion: PLAN.horaAprobacion };
    const antes = proyectar(mundo, est, h - 1, mundo.vistaDia(mundo.dia(h)), cfg);
    const despues = proyectar(mundo, est, h - 1, mundo.vistaEnCurso(h), cfg);
    const cambios = compararPlanes(antes, despues);
    const cortesAntes = antes.map((x) => x.corte_previsto).filter((x) => x !== null);
    const cortesDespues = despues.map((x) => x.corte_previsto).filter((x) => x !== null);
    const clima = resumenClima(mundo, h);
    const mm48 = Math.round(Object.values(clima.lluvia_prevista_mm).slice(0, 2).reduce((s, v) => s + v, 0));
    // Same order the coordinator gets when she asks "¿Qué saco primero?" at this hour.
    const primero = urgencias(mundo, est, h, mundo.vistaEnCurso(h)).filter((u) => mundo.tieneSalida(mundo.real, mundo.lotes[u.i], h)).slice(0, 3).map((u) => u.productor);
    const embolsan = despues.filter((x) => x.silobolsa && x.queda_t > 0 && x.en_campo > 0);
    const esperan = despues.filter((x) => !x.silobolsa && x.queda_t > 0);
    const hechos = {
      plan_aprobado: control.planAprobado,
      regla: 'Con lluvia en curso no se confía en el horario del pronóstico: lo previsto para 48 horas se supone en las próximas 12.',
      previsto_48h_mm: mm48,
      corte_previsto_antes: fechaHora(Math.min(...cortesAntes)),
      corte_previsto_ahora: `hoy entre las ${hhmm(Math.min(...cortesDespues))} y las ${hhmm(Math.max(...cortesDespues))}`,
      lotes_que_cambian: cambios.length,
      salen_primero_hoy: primero,
      conviene_embolsar: embolsan.map((x) => ({ productor: x.productor, toneladas: x.queda_t })),
      quedan_esperando: esperan.map((x) => ({ productor: x.productor, toneladas: x.queda_t })),
    };
    const texto = control.planAprobado
      ? `Empezó a llover. El pronóstico daba lo fuerte para mañana, pero con lluvia en curso no confío en el horario: supongo que los ${mm48} mm previstos caen en las próximas 12 horas.\n\nCon el pronóstico de esta mañana el primer corte era el ${hechos.corte_previsto_antes}. Ahora lo calculo ${hechos.corte_previsto_ahora}. Replanifiqué y el plan cambia para ${cambios.length} lotes. Ahora salen primero ${lista(primero)}.${embolsan.length ? ` A ${lista(embolsan.map((x) => x.productor))} les aviso que embolsen lo que no llegue a salir.` : ''}`
      : `Empezó a llover antes de lo previsto. Calculo cortes ${hechos.corte_previsto_ahora}. A ritmo normal, a las ${hhmm(h)} quedan ${numero(control.contadores.campo)} t en el campo sin protección.`;
    return {
      hechos,
      texto,
      acciones(ui) {
        if (!control.planAprobado) return;
        ui.chats.enviar('camionero', { a: 'todos', texto: (c) => `${c.nombre}, se adelantó la lluvia. Calculo cortes ${hechos.corte_previsto_ahora}. Cambia el orden de los lotes: primero ${lista(primero)}. Volvé antes de que oscurezca.` });
        for (const x of embolsan) ui.chats.enviar('productor', { a: x.lote, texto: `Se adelantó la lluvia y hoy no llegamos a sacar todo. Conviene cosechar y embolsar ${numero(x.queda_t)} t antes de la noche.` });
      },
    };
  },

  corte(control) {
    const { mundo, h, estado: est } = control;
    const r = tramoCortadoRelevante(mundo, est, h);
    if (!r) {
      const res = mundo.resumenColores(h);
      return { hechos: { sin_cortes_en_rutas: true }, texto: `Todavía no se cortó ninguna ruta habitual. Hay ${numero(res.amarillo)}% de los caminos de tierra en amarillo.`, acciones: (ui) => ui.mapa.enfocarZona() };
    }
    const e = mundo.explicar(r.k, h);
    const alt = mundo.ruta(mundo.real, r.lote, h);
    const camiones = est.camiones.filter((c) => c.viaje && c.viaje.lote === r.lote.id).map((c) => mundo.flota.find((f) => f.id === c.id));
    const hechos = {
      lote: r.lote.productor,
      tramo_cortado: e.id,
      donde: nombreTramo(mundo, r.k),
      por_que: { agua_retenida_mm: e.agua_retenida_mm, se_corta_con_mm: e.umbral_corte_mm, lluvia_24h_mm: e.lluvia_24h_mm, cruza_agua: e.cruza_agua, obra: e.agua_obra, categoria: e.categoria, humedad_suelo: e.humedad_suelo },
      ruta_habitual_km: r.lote.ruta_habitual_km,
      ruta_alternativa_km: alt ? Math.round(alt.km * 10) / 10 : null,
      camiones_en_ese_lote: camiones.map((c) => c.chofer),
    };
    const porQue = `retiene ${numero(e.agua_retenida_mm, 1)} mm de agua y se corta con ${numero(e.umbral_corte_mm, 1)}; en 24 horas llovieron ${numero(e.lluvia_24h_mm, 1)} mm${e.cruza_agua ? ` y cruza un curso de agua ${e.agua_obra === 'sin_obra' ? 'sin puente' : `con ${e.agua_obra}`}` : ''}`;
    return {
      hechos,
      texto: alt
        ? `Primer corte. El camino habitual al lote de ${r.lote.productor} no se pasa en ${nombreTramo(mundo, r.k)}: ${porQue}.\n\nMando los camiones por la ruta alternativa: ${numero(alt.km, 1)} km en lugar de ${numero(r.lote.ruta_habitual_km, 1)}. En el mapa te dejo abierta la cuenta de agua de ese tramo.`
        : `Se cortó el camino al lote de ${r.lote.productor} en ${nombreTramo(mundo, r.k)}: ${porQue}. No hay ruta alternativa.`,
      async acciones(ui) {
        control.seleccionar({ tipo: 'tramo', k: r.k });
        ui.mapa.enfocarTramo(r.k);
        if (camiones.length && alt) {
          ui.chats.enviar('camionero', { a: camiones.map((c) => c.id), texto: (c) => `${c.nombre}, se cortó ${nombreTramo(mundo, r.k)} camino al lote de ${r.lote.productor}. Andá por la ruta alternativa: ${numero(alt.km, 1)} km. Ya la tenés en el mapa.` });
          ui.chats.abrir('camionero', camiones[0].id);
        }
        if (!alt) return;
        // The road analysis stays open; the camera then pulls back to show the way around.
        await espera(3200);
        if (control.h !== h || control.reproduciendo || control.hoy) return;
        ui.mapa.compararRutas(alt, r.lote, r.k);
      },
    };
  },

  camionero(control) {
    const { mundo, h, estado: est } = control;
    const d = tramoDudoso(mundo, est, h);
    if (!d) return { hechos: { sin_tramos_dudosos_en_ruta: true }, texto: 'No hay camiones pasando por tramos amarillos en este momento.', acciones: () => {} };
    return {
      hechos: {
        tramo: d.explicacion.id, donde: nombreTramo(mundo, d.k), camion: d.camion, chofer: mundo.flota.find((f) => f.id === d.camion).chofer,
        lote: mundo.lotes[d.i].productor, agua_retenida_mm: d.explicacion.agua_retenida_mm, se_corta_con_mm: d.explicacion.umbral_corte_mm,
      },
      texto: `Hay un tramo dudoso en la ruta al lote de ${mundo.lotes[d.i].productor}: retiene ${numero(d.explicacion.agua_retenida_mm, 1)} mm y se corta con ${numero(d.explicacion.umbral_corte_mm, 1)}. Con las reglas no alcanza para decidir: le pregunto al camionero que está ahí.`,
      acciones: (ui) => ui.preguntarCamionero(d.k, d),
    };
  },

  embolsar(control) {
    const { mundo, h, estado: est } = control;
    const lotes = estadoLotes(mundo, est, h).filter((l) => !l.tiene_salida && l.en_campo + l.embolsado > 0);
    const conBolsa = lotes.filter((l) => l.silobolsa);
    const sinBolsa = lotes.filter((l) => !l.silobolsa);
    const res = mundo.resumenColores(h);
    const hechos = {
      lotes_sin_salida: lotes.length,
      caminos_de_tierra_en_rojo_pct: Math.round(res.rojo),
      embolsan: conBolsa.map((l) => ({ productor: l.productor, toneladas: l.embolsado + l.en_campo })),
      esperan: sinBolsa.map((l) => ({ productor: l.productor, toneladas: l.en_campo, reapertura_prevista: l.reapertura_prevista })),
    };
    const tBolsa = suma(conBolsa, (l) => l.embolsado);
    const tRiesgo = suma(lotes, (l) => l.en_campo);
    hechos.plan_aprobado = control.planAprobado;
    hechos.embolsadas_hasta_ahora_t = tBolsa;
    hechos.sin_proteccion_en_lotes_sin_salida_t = tRiesgo;
    let texto;
    if (!lotes.length) texto = `${numero(res.rojo)}% de los caminos de tierra está cortado, pero ya no queda grano en lotes sin salida.`;
    else if (control.planAprobado) {
      texto = `${numero(res.rojo)}% de los caminos de tierra está cortado y ${lotes.length} lotes quedaron sin salida.\n\nAvisé a los productores. ${conBolsa.length ? `Los ${conBolsa.length} que tienen silobolsa embolsaron: son ${numero(tBolsa)} t protegidas hasta ahora. ` : ''}${sinBolsa.length ? `A los ${sinBolsa.length} que no tienen les dije cuándo calculo que reabre su camino: ahí quedan ${numero(tRiesgo)} t sin protección.` : ''}`;
    } else {
      // Without the plan nobody was warned in time: nothing was bagged.
      texto = `${numero(res.rojo)}% de los caminos de tierra está cortado y ${lotes.length} lotes quedaron sin salida, con ${numero(tRiesgo)} t en el campo sin protección.\n\nSin el plan no hubo aviso a tiempo para embolsar. Les avisé a los productores cuándo calculo que reabre cada camino.`;
    }
    return {
      hechos,
      texto,
      acciones(ui) {
        ui.mapa.enfocarZona();
        for (const l of lotes) ui.chats.enviar('productor', { a: l.id, texto: mensajeProductor(control, mundo.lotes.find((x) => x.id === l.id)) });
      },
    };
  },

  reapertura(control) {
    const { mundo, h, estado: est } = control;
    const c = mundo.celdas[0];
    const dia = (d) => Math.round(c.lluvia.slice(d * 24, d * 24 + 24).reduce((s, v) => s + v, 0) * 10) / 10;
    const lotes = estadoLotes(mundo, est, h);
    const pendientes = lotes.filter((l) => l.en_campo + l.embolsado > 0);
    const conSalida = lotes.filter((l) => l.tiene_salida);
    const res = mundo.resumenColores(h);
    const hechos = {
      dejo_de_llover: fechaHora(mundo.finLluvia),
      lluvia_mm: { sabado: dia(2), domingo: dia(3), total: Math.round((dia(2) + dia(3)) * 10) / 10 },
      caminos_de_tierra_pct: { verde: Math.round(res.verde), amarillo: Math.round(res.amarillo), rojo: Math.round(res.rojo) },
      lotes_con_salida: conSalida.length,
      pendientes: pendientes.map((l) => ({ productor: l.productor, toneladas: l.en_campo + l.embolsado, tiene_salida: l.tiene_salida, reapertura_prevista: l.reapertura_prevista })),
    };
    const hoy = pendientes.filter((l) => l.tiene_salida).map((l) => l.productor);
    const despues = pendientes.filter((l) => !l.tiene_salida);
    const conFecha = (l) => `${l.productor} (${l.reapertura_prevista?.replace(' a las ', ', ') ?? 'sin fecha'})`;
    const lento = tramoMasLento(mundo, est, h);
    const muestra = lento
      ? `\n\nTe marco en el mapa el que más va a tardar: ${nombreTramo(mundo, lento.k)}, en la ruta al lote de ${lento.lote.productor}. Retiene ${numero(lento.explicacion.agua_retenida_mm, 1)} mm, pierde la mitad cada ${Math.round(lento.explicacion.vida_media_h)} horas y le faltan unas ${lento.explicacion.horas_para_verde} para volver a verde. Tocá cualquier camino y te muestro su cuenta de agua.`
      : '';
    if (lento) hechos.camino_que_mas_tarda = { donde: nombreTramo(mundo, lento.k), lote: lento.lote.productor, agua_retenida_mm: lento.explicacion.agua_retenida_mm, horas_para_verde: lento.explicacion.horas_para_verde, invitacion: 'Tocá cualquier camino del mapa para ver su cuenta de agua.' };
    return {
      hechos,
      texto: `Dejó de llover a medianoche. Cayeron ${numero(dia(2) + dia(3))} mm en dos días: ${numero(dia(2))} el sábado y ${numero(dia(3))} el domingo.\n\nLos caminos reabren escalonados: primero el ripio y los caminos altos, al final los cruces de agua. Hoy tienen salida ${conSalida.length} de ${lotes.length} lotes. Programé los que tienen grano pendiente: ${hoy.length ? `hoy ${hoy.length === 1 ? 'sale' : 'salen'} ${lista(hoy)}` : 'hoy todavía no sale ninguno'}${despues.length ? `. Esperan a que reabra su camino: ${(despues.length > 4 ? despues.slice(0, 4).map(conFecha).join(', ') + ` y ${despues.length - 4} más` : lista(despues.map(conFecha)))}` : ''}.${muestra}`,
      async acciones(ui) {
        // First the whole zone, where the staggered reopening shows; then the road that will take longest.
        ui.mapa.enfocarZona();
        if (lento) {
          await espera(3200);
          if (control.h !== h || control.reproduciendo || control.hoy) return;
          control.seleccionar({ tipo: 'tramo', k: lento.k });
          ui.mapa.enfocarTramo(lento.k);
        }
        ui.chats.enviar('camionero', { a: 'todos', texto: (c) => mensajePlanPara(control, c.id) });
        for (const l of pendientes) ui.chats.enviar('productor', { a: l.id, texto: mensajeProductor(control, mundo.lotes.find((x) => x.id === l.id)) });
      },
    };
  },

  balance(control) {
    const { mundo, h } = control;
    control.referencia ??= correrSemana(mundo, { conPlan: true });
    const fin = mundo.finLluvia;
    const b = (sem) => {
      const c = sem.historia[fin].cont;
      const f = sem.historia[h].cont;
      return { a_tiempo_t: c.aTiempo, embolsadas_t: c.bolsa, en_riesgo_t: c.riesgo, retiradas_despues_t: f.despues, quedan_en_el_campo_t: f.campo + f.bolsa };
    };
    const sin = b(control.sinPlan);
    const con = b(control.planAprobado ? control.semana : control.referencia);
    const res = mundo.resumenColores(h);
    const c = mundo.celdas[0];
    const sinSalida = mundo.lotes.filter((l) => !mundo.tieneSalida(mundo.real, l, h)).length;
    const hechos = {
      plan_aprobado: control.planAprobado,
      con_plan: con,
      sin_plan: sin,
      baja_del_riesgo_pct: Math.round((1 - con.en_riesgo_t / sin.en_riesgo_t) * 100),
      caminos_de_tierra_sin_reabrir_pct: Math.round(res.rojo + res.amarillo),
      caminos_en_rojo_pct: Math.round(res.rojo),
      humedad_suelo: { ahora: c.humedad[h], antes_del_temporal: c.hum_base },
      lotes_sin_salida: sinSalida,
    };
    const ultimo = tramoMasLento(mundo, control.estado, h, false);
    if (ultimo) hechos.ultimo_camino_en_reabrir = { donde: nombreTramo(mundo, ultimo.k), agua_retenida_mm: ultimo.explicacion.agua_retenida_mm, se_corta_con_mm: ultimo.explicacion.umbral_corte_mm };
    const comparacion = `Sin plan: ${numero(sin.a_tiempo_t)} t a tiempo y ${numero(sin.en_riesgo_t)} en riesgo. Con plan: ${numero(con.a_tiempo_t)} t a tiempo, ${numero(con.embolsadas_t)} embolsadas y ${numero(con.en_riesgo_t)} en riesgo. Son ${hechos.baja_del_riesgo_pct}% menos de toneladas en riesgo.`;
    return {
      hechos,
      texto: `Balance de la semana. ${control.planAprobado ? comparacion : `${comparacion.replace('Con plan:', 'Con el plan habrían sido')}`}\n\nTodavía queda ${numero(res.rojo + res.amarillo)}% de los caminos de tierra sin reabrir, sobre todo cerca de los cursos de agua. La humedad del suelo sigue en ${numero(c.humedad[h], 2)}, contra ${numero(c.hum_base, 2)} antes del temporal.${ultimo ? ` Te dejo marcado uno de los que siguen cortados: ${nombreTramo(mundo, ultimo.k)}, con ${numero(ultimo.explicacion.agua_retenida_mm, 1)} mm retenidos.` : ''}`,
      async acciones(ui) {
        ui.mapa.enfocarZona();
        if (!ultimo) return;
        await espera(3200);
        if (control.h !== h || control.reproduciendo || control.hoy) return;
        control.seleccionar({ tipo: 'tramo', k: ultimo.k });
        ui.mapa.enfocarTramo(ultimo.k);
      },
    };
  },

  hoy(control) {
    const hoy = control.hoy;
    const ll = hoy.lluvia;
    const fecha = (f) => new Date(`${f}T12:00:00`).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
    const r = hoy.resumen;
    const hechos = {
      fecha_de_hoy: fecha(new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' })),
      en_vivo: hoy.datos.en_vivo,
      aviso: hoy.datos.aviso ?? null,
      caminos_de_tierra_pct: r ? { verde: Math.round(r.verde), amarillo: Math.round(r.amarillo), rojo: Math.round(r.rojo) } : null,
      lluvia_ultimos_7_dias_mm: r?.lluvia_7_dias_mm ?? null,
      proxima_lluvia_de_5mm_o_mas: ll.proxima ? { fecha: fecha(ll.proxima.fecha), mm: ll.proxima.mm, probabilidad_pct: ll.proxima.probabilidad } : null,
      maximo_en_16_dias: { fecha: fecha(ll.maxima.fecha), mm: ll.maxima.mm },
      primer_corte_previsto: r?.primer_corte_previsto ?? null,
    };
    const piso = !r ? '' : r.rojo < 1 && r.amarillo < 5 ? `Hoy hay piso: ${numero(r.verde)}% de los caminos de tierra está en verde.` : `Hoy ${numero(r.verde)}% de los caminos de tierra está en verde, ${numero(r.amarillo)}% en amarillo y ${numero(r.rojo)}% en rojo.`;
    const lluvia = ll.proxima
      ? `La próxima lluvia de 5 mm o más es el ${fecha(ll.proxima.fecha)}: ${numero(ll.proxima.mm, 1)} mm${ll.proxima.probabilidad !== null ? `, con ${ll.proxima.probabilidad}% de probabilidad` : ''}.`
      : `No hay lluvias de 5 mm o más en los próximos 16 días: el máximo es ${numero(ll.maxima.mm, 1)} mm el ${fecha(ll.maxima.fecha)}.`;
    const corte = r?.primer_corte_previsto ? ' Con ese pronóstico calculo cortes en la semana.' : r ? ' Con ese pronóstico no calculo ningún corte en los próximos 7 días.' : ' Sin el pronóstico por hora no puedo pintar el mapa de hoy.';
    return {
      hechos,
      texto: `${hechos.fecha_de_hoy[0].toUpperCase()}${hechos.fecha_de_hoy.slice(1)}. ${piso} ${lluvia}${corte}${hoy.datos.aviso ? `\n\n${hoy.datos.aviso}` : ''}`.trim(),
      acciones: (ui) => ui.mapa.enfocarZona(),
    };
  },
};

// Answer of the truck driver to a yellow segment: changes the colour, recalculates and tells what changed.
export function respuestaCamionero(control, ui, k, dudoso, pasa) {
  const { mundo, h } = control;
  const viaje = dudoso ? control.estado.camiones.find((c) => c.id === dudoso.camion)?.viaje : null;
  const camion = mundo.flota.find((f) => f.id === (dudoso?.camion ?? 'C1'));
  const afectados = mundo.lotes.filter((l) => {
    const r = mundo.ruta(mundo.real, l, h);
    return r && r.tramos.includes(k);
  });
  const texto = pasa ? 'Sí, pasé recién. Está pesado pero se pasa.' : 'No, hay agua sobre el camino. Me vuelvo.';
  ui.chats.enviar('camionero', { de: 'ellos', a: camion.id, texto, abrir: true });
  control.reportar(k, pasa, { chofer: camion.chofer, texto });
  control.seleccionar({ tipo: 'tramo', k });
  const cambios = afectados.map((l) => {
    const r = mundo.ruta(mundo.real, l, h);
    return { lote: l, ruta: r };
  });
  const sinSalida = cambios.filter((c) => !c.ruta).map((c) => c.lote);
  const desviados = cambios.filter((c) => c.ruta && !pasa);
  let efecto;
  if (pasa) efecto = `Marqué el tramo en verde. ${afectados.length ? `La ruta al lote de ${lista(afectados.map((l) => l.productor))} queda confirmada.` : ''}`;
  else if (sinSalida.length) efecto = `Marqué el tramo en rojo y recalculé: ${sinSalida.length === 1 ? `el lote de ${sinSalida[0].productor} queda` : `los lotes de ${lista(sinSalida.map((l) => l.productor))} quedan`} sin salida.`;
  else if (desviados.length) efecto = `Marqué el tramo en rojo y recalculé: ${lista(desviados.map((c) => `al lote de ${c.lote.productor} se va por otra ruta de ${numero(c.ruta.km, 1)} km`))}.`;
  else efecto = 'Marqué el tramo en rojo y recalculé el plan.';
  for (const l of sinSalida) ui.chats.enviar('productor', { a: l.id, texto: mensajeProductor(control, l), abrir: sinSalida.length === 1 });
  if (desviados.length) ui.mapa.enfocarRuta(desviados[0].ruta, desviados[0].lote.id);
  else ui.mapa.enfocarTramo(k);
  return {
    hechos: { chofer: camion.chofer, pasa, tramo: mundo.tramos[k].id, lotes_sin_salida: sinSalida.map((l) => l.productor), lotes_desviados: desviados.map((c) => ({ productor: c.lote.productor, km: Math.round(c.ruta.km * 10) / 10 })), viaje_en_curso: Boolean(viaje) },
    texto: `${camion.chofer} dice que ${pasa ? 'se pasa' : 'no se pasa'}. ${efecto} La respuesta queda en el historial del tramo y vale mientras siga dudoso.`,
  };
}
