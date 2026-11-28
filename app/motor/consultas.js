// Read-only questions over the engine state. Everything the AI says comes from here:
// the model reads these answers, it never computes a colour, a route or a priority.

import { PLAN, urgencias, duracionViaje } from './plan.js';
import { ROJO, AMARILLO, COLORES, esTierra } from './semaforo.js';
import { mismosTramos } from './ruteo.js';

export const DIAS = ['jueves 28', 'viernes 29', 'sábado 30', 'domingo 31', 'lunes 1', 'martes 2', 'miércoles 3', 'jueves 4'];
const NOMBRE_DIA = ['jueves', 'viernes', 'sábado', 'domingo', 'lunes', 'martes', 'miércoles', 'jueves'];

export const fechaHora = (h) => `${DIAS[Math.floor(h / 24)]} a las ${String(h % 24).padStart(2, '0')}:00`;
export const horaCorta = (h) => `${NOMBRE_DIA[Math.floor(h / 24)].slice(0, 3)} ${String(h % 24).padStart(2, '0')}:00`;
export const numero = (n, d = 0) => Number(n).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });

// Day index for a day name said at hour h: the next day with that name, today included.
export function diaPorNombre(nombre, h) {
  const n = nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const hoy = Math.floor(h / 24);
  if (n === 'hoy') return hoy;
  if (n === 'manana') return Math.min(7, hoy + 1);
  const limpio = NOMBRE_DIA.map((d) => d.normalize('NFD').replace(/[̀-ͯ]/g, ''));
  for (let d = hoy; d < 8; d++) if (limpio[d].startsWith(n.slice(0, 3))) return d;
  for (let d = 0; d < hoy; d++) if (limpio[d].startsWith(n.slice(0, 3))) return d;
  return null;
}

export function buscarLote(mundo, texto) {
  const n = String(texto).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return mundo.lotes.find((l) => l.id.toLowerCase() === n || n.includes(l.productor.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''))) ?? null;
}

// A truck by its number ("camión 3", "C3") or by the name of its driver ("Rubén").
export function buscarCamion(mundo, texto) {
  const n = String(texto).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const m = n.match(/(\d{1,2})/);
  if (m) return mundo.flota.find((c) => c.numero === Number(m[1])) ?? null;
  return mundo.flota.find((c) => new RegExp(`\\b${c.chofer.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')}\\b`).test(n)) ?? null;
}

// The view to use for hour x when standing at hour h: reality up to now, the planner's belief after.
const vistaPara = (mundo, h, x) => (x <= h ? mundo.real : mundo.creencia(h));

// Lot by lot: tonnes, way out now, usual route state and what the plan expects.
export function estadoLotes(mundo, est, h) {
  const creencia = mundo.creencia(h);
  const orden = urgencias(mundo, est, h, creencia);
  return mundo.lotes.map((lote, i) => {
    const e = est.lotes[i];
    const ruta = mundo.ruta(mundo.real, lote, h);
    const cortados = lote.habitual.filter((k) => mundo.color(mundo.real, k, h) === ROJO);
    const corte = ruta ? mundo.corte(creencia, lote, h) : null;
    const reabre = ruta ? null : mundo.reapertura(creencia, lote, h);
    const puesto = orden.findIndex((u) => u.lote === lote.id);
    return {
      id: lote.id, productor: lote.productor, silobolsa: lote.silobolsa, direccion: lote.direccion,
      toneladas: lote.toneladas, en_campo: e.campo, embolsado: e.bolsa, en_viaje: e.viaje, entregado: e.entregado,
      tiene_salida: Boolean(ruta),
      ruta_km: ruta ? Math.round(ruta.km * 10) / 10 : null,
      ruta_habitual_km: lote.ruta_habitual_km,
      por_alternativa: Boolean(ruta && cortados.length),
      tramos_amarillos: ruta ? ruta.amarillos.length : 0,
      tramo_cortado: cortados.length ? mundo.tramos[cortados[0]].id : null,
      corte_previsto: corte === null || corte === Infinity ? null : fechaHora(corte),
      reapertura_prevista: reabre === null ? null : reabre === Infinity ? 'después del jueves 4' : fechaHora(reabre),
      prioridad: puesto >= 0 ? puesto + 1 : null,
      camiones: est.camiones.filter((c) => c.viaje && c.viaje.i === i).map((c) => c.id),
    };
  });
}

// "¿Qué saco primero?": the lots in urgency order, with the reason of each place.
export function prioridades(mundo, est, h) {
  return urgencias(mundo, est, h, mundo.creencia(h)).map((u, i) => {
    const lote = mundo.lotes[u.i];
    const sale = mundo.tieneSalida(mundo.real, lote, h);
    const motivos = [`${numero(u.campo + u.bolsa)} t en el campo`, lote.silobolsa ? 'tiene silobolsa (cuenta simple)' : 'sin silobolsa (cuenta doble)'];
    if (!sale) motivos.push('ahora no tiene salida');
    else if (u.corte_previsto !== null) motivos.push(`corte previsto el ${fechaHora(u.corte_previsto)}: ${u.horas_habiles_hasta_corte === 1 ? 'queda 1 hora' : `quedan ${u.horas_habiles_hasta_corte} horas`} de jornada antes`);
    else motivos.push('sin corte previsto');
    return { puesto: i + 1, lote: lote.id, productor: lote.productor, tiene_salida: sale, toneladas: u.campo + u.bolsa, silobolsa: lote.silobolsa, motivo: motivos.join(', ') };
  });
}

// "¿Puedo sacar 300 toneladas del lote de Pérez el jueves?"
export function consultarSalida(mundo, est, h, loteId, toneladas, dia) {
  const lote = mundo.lotes.find((l) => l.id === loteId);
  const i = mundo.lotes.indexOf(lote);
  const disponible = est.lotes[i].campo + est.lotes[i].bolsa;
  const desde = Math.max(h, dia * 24 + PLAN.horaDesde);
  const hasta = dia * 24 + PLAN.horaHasta;
  const base = { lote: lote.id, productor: lote.productor, dia: DIAS[dia], toneladas_pedidas: toneladas, toneladas_en_el_lote: disponible };
  if (dia * 24 + PLAN.horaHasta <= h) return { ...base, posible: false, motivo: `El ${DIAS[dia]} ya pasó.` };
  if (disponible <= 0) {
    const enViaje = est.lotes[i].viaje;
    return { ...base, posible: false, motivo: enViaje > 0 ? `En ese lote ya no queda grano en el campo: las últimas ${numero(enViaje)} t están en camino al acopio.` : 'Ese lote ya se entregó completo.' };
  }

  // Hours of that working day in which the lot has a way out.
  const abiertas = [];
  let ruta = null;
  for (let x = desde; x < hasta; x++) {
    const v = vistaPara(mundo, h, x);
    if (!mundo.tieneSalida(v, lote, x)) continue;
    abiertas.push(x);
    ruta ??= { r: mundo.ruta(v, lote, x), v, x };
  }
  if (!abiertas.length) {
    const reabre = mundo.reapertura(mundo.creencia(h), lote, desde);
    return { ...base, posible: false, motivo: `Ese día el lote no tiene salida.`, reapertura_prevista: reabre === Infinity ? 'después del jueves 4' : fechaHora(reabre) };
  }
  const dur = duracionViaje(ruta.r.km);
  const ultimaSalida = Math.min(abiertas.at(-1), hasta - dur);
  const vueltas = Math.max(0, Math.floor((ultimaSalida - abiertas[0]) / dur) + 1);
  const capacidad = vueltas * PLAN.maxCamionesPorLote * PLAN.capacidadT;
  const pedido = Math.min(toneladas, disponible);
  const viajes = Math.ceil(pedido / PLAN.capacidadT);
  const cortado = lote.habitual.find((k) => mundo.color(ruta.v, k, ruta.x) === ROJO);
  return {
    ...base,
    posible: capacidad >= pedido,
    toneladas_posibles: Math.min(capacidad, disponible),
    viajes_necesarios: viajes,
    camiones_necesarios: Math.min(PLAN.maxCamionesPorLote, Math.ceil(viajes / Math.max(1, vueltas))),
    ventana: `de ${String(abiertas[0] % 24).padStart(2, '0')}:00 a ${String((abiertas.at(-1) + 1) % 24).padStart(2, '0')}:00`,
    ruta_km: Math.round(ruta.r.km * 10) / 10,
    horas_por_viaje: dur,
    por_alternativa: cortado !== undefined,
    tramo_cortado_en_ruta_habitual: cortado !== undefined ? mundo.tramos[cortado].id : null,
    tramos_amarillos: ruta.r.amarillos.length,
    basado_en: desde > h ? 'pronóstico' : 'estado actual',
    motivo: capacidad >= pedido
      ? `Hay salida ${desde > h ? 'prevista ' : ''}y alcanza con ${viajes} viajes.`
      : `Hay salida, pero ese día entran ${numero(Math.min(capacidad, disponible))} t como máximo.`,
  };
}

// The segment that best answers "why can't I go that way?" when nothing is selected:
// a red segment on the usual route of a lot that still has grain, the nearest to the depot first.
export function tramoCortadoRelevante(mundo, est, h, loteId) {
  const lotes = loteId ? mundo.lotes.filter((l) => l.id === loteId) : mundo.lotes;
  for (const lote of lotes) {
    const i = mundo.lotes.indexOf(lote);
    // A lot still matters while it has grain in the field or trucks on the road.
    if (!loteId && est.lotes[i].campo + est.lotes[i].bolsa + est.lotes[i].viaje <= 0) continue;
    const k = lote.habitual.find((x) => mundo.color(mundo.real, x, h) === ROJO);
    if (k !== undefined) return { k, lote };
  }
  return null;
}

// Another route for a lot: avoids the most doubtful segment of the current one.
export function rutaAlternativa(mundo, h, lote, evitarActual) {
  const actual = mundo.ruta(mundo.real, lote, h, evitarActual);
  if (!actual) return { posible: false, motivo: 'El lote no tiene salida ahora.' };
  const candidatos = actual.tramos.filter((k) => k !== lote.k && esTierra(mundo.tramos[k].clase));
  // Most doubtful first: yellow segments, then the longest earth segments.
  candidatos.sort((a, b) => (mundo.color(mundo.real, b, h) === AMARILLO) - (mundo.color(mundo.real, a, h) === AMARILLO) || mundo.tramos[b].km - mundo.tramos[a].km);
  for (const k of candidatos) {
    const evitar = new Set([...(evitarActual ?? []), k]);
    const nueva = mundo.ruta(mundo.real, lote, h, evitar);
    if (nueva && !mismosTramos(nueva, actual)) {
      return {
        posible: true, evitar, evita_tramo: mundo.tramos[k].id, evita_k: k, color_evitado: COLORES[mundo.color(mundo.real, k, h)],
        km_antes: Math.round(actual.km * 10) / 10, km_despues: Math.round(nueva.km * 10) / 10, ruta: nueva,
        tramos_amarillos: nueva.amarillos.length,
      };
    }
  }
  return { posible: false, motivo: 'No hay otra ruta sin tramos rojos.', km_antes: Math.round(actual.km * 10) / 10 };
}

// The red segment that will take longest to reopen on the usual routes of the lots (all of them, or the
// ones still waiting): the one worth showing when the roads start to come back.
export function tramoMasLento(mundo, est, h, soloPendientes = true) {
  let mejor = null;
  mundo.lotes.forEach((lote, i) => {
    if (soloPendientes && est.lotes[i].campo + est.lotes[i].bolsa <= 0) return;
    for (const k of lote.habitual) {
      if (mundo.color(mundo.real, k, h) !== ROJO) continue;
      const e = mundo.explicar(k, h);
      if (!mejor || (e.horas_para_verde ?? 0) > (mejor.explicacion.horas_para_verde ?? 0)) mejor = { k, lote, explicacion: e };
    }
  });
  return mejor;
}

// The yellow segment that most deserves a question to a truck driver: on the route of a truck that is
// out now or leaves next, the one closest to its cut threshold.
export function tramoDudoso(mundo, est, h) {
  let mejor = null;
  for (const c of est.camiones) {
    const v = c.viaje;
    if (!v || !v.amarillos.length) continue;
    for (const k of v.amarillos) {
      if (mundo.reportes.some((r) => r.k === k && h >= r.desde && h < r.hasta)) continue;
      if (mundo.color(mundo.real, k, h) !== AMARILLO) continue;
      const e = mundo.explicar(k, h);
      const cerca = e.agua_retenida_mm / e.umbral_corte_mm;
      if (!mejor || cerca > mejor.cerca) mejor = { k, camion: c.id, lote: v.lote, i: v.i, cerca, explicacion: e };
    }
  }
  return mejor;
}

// Rain summary of the central cell and of what the planner believes for the next days.
export function resumenClima(mundo, h) {
  const c = mundo.celdas[0];
  const suma = (serie, a, b) => serie.slice(Math.max(0, a), b + 1).reduce((s, v) => s + (v ?? 0), 0);
  const v = mundo.creencia(h);
  const hoy = Math.floor(h / 24);
  const previsto = {};
  for (let d = hoy; d < Math.min(8, hoy + 4); d++) {
    const a = Math.max(h + 1, d * 24);
    if (a > d * 24 + 23) continue;
    previsto[DIAS[d]] = Math.round(suma(v.lluvia[0], a, d * 24 + 23) * 10) / 10;
  }
  return {
    lluvia_ultima_hora_mm: c.lluvia[h],
    lluvia_24h_mm: Math.round(suma(c.lluvia, h - 23, h) * 10) / 10,
    lluvia_72h_mm: Math.round(suma(c.lluvia, h - 71, h) * 10) / 10,
    humedad_suelo: c.humedad[h],
    humedad_antes_del_temporal: c.hum_base,
    lluvia_prevista_mm: previsto,
    vista: v.id.startsWith('curso') ? 'lluvia en curso: lo previsto para 48 horas se supone en las próximas 12' : `pronóstico emitido el ${DIAS[hoy]}`,
  };
}
