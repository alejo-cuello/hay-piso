// Dispatch plan. Fixed rules, hour by hour: which truck goes to which lot, by which route.
// The language model never decides any of this: it reads the result and asks for changes through `decisiones`.

import { mismosTramos } from './ruteo.js';

export const PLAN = {
  horaDesde: 6, // first departure of the day
  horaHasta: 21, // every truck is back by this hour
  velocidadKmH: 40,
  horasFijas: 1.5, // loading plus unloading per trip
  capacidadT: 30,
  maxCamionesPorLote: 4,
  camionesRitmoNormal: 6, // trucks the depot uses on a normal day
  horaAprobacion: 8, // Thursday 28, 08:00: the coordinator approves the proposal
  pesoSinSilobolsa: 2, // a tonne without silo bag weighs double in the urgency
  pesoBolsa: 0.2, // grain already bagged is the least urgent
};

const SIN_CORTE = 1000;

export function duracionViaje(km) {
  return Math.ceil((2 * km) / PLAN.velocidadKmH + PLAN.horasFijas);
}

export function estadoInicial(mundo) {
  return {
    lotes: mundo.lotes.map((l) => ({
      id: l.id,
      campo: l.toneladas, // in the field, unprotected
      bolsa: 0, // in the field, inside a silo bag
      viaje: 0, // on a truck
      entregado: 0,
      aTiempo: null, // delivered before the storm ended (frozen when the rain stops)
      riesgo: null, // caught unprotected by the storm (frozen when the rain stops)
      embolsadoEn: null,
      sinSalidaDesde: null,
    })),
    camiones: mundo.flota.map((c) => ({ id: c.id, libreDesde: 0, viaje: null })),
    viajes: [],
    avisos: [], // facts the interface turns into messages
  };
}

function clonar(est) {
  return {
    lotes: est.lotes.map((l) => ({ ...l })),
    camiones: est.camiones.map((c) => ({ ...c })),
    viajes: [...est.viajes],
    avisos: [...est.avisos],
  };
}

// Working hours left between h and the predicted cut of a lot.
function horasHabiles(h, corte) {
  if (corte === Infinity) return SIN_CORTE;
  let n = 0;
  for (let i = h; i < corte; i++) {
    const hd = i % 24;
    if (hd >= PLAN.horaDesde && hd < PLAN.horaHasta - 2) n++;
  }
  return Math.max(1, n);
}

// Urgency of every lot at hour h: more tonnes, no silo bag, and the road that is cut first.
// `creencia` is the weather view the planner believes; it only orders the lots.
export function urgencias(mundo, est, h, creencia) {
  return mundo.lotes
    .map((lote, i) => {
      const e = est.lotes[i];
      const corte = mundo.corte(creencia, lote, h);
      const horas = horasHabiles(h, corte);
      const peso = e.campo * (lote.silobolsa ? 1 : PLAN.pesoSinSilobolsa) + e.bolsa * PLAN.pesoBolsa;
      return {
        lote: lote.id, productor: lote.productor, i,
        campo: e.campo, bolsa: e.bolsa, silobolsa: lote.silobolsa,
        corte_previsto: corte === Infinity ? null : corte,
        horas_habiles_hasta_corte: horas === SIN_CORTE ? null : horas,
        urgencia: horas === SIN_CORTE ? peso / SIN_CORTE : peso / horas,
      };
    })
    .filter((u) => u.campo + u.bolsa > 0)
    .sort((a, b) => b.urgencia - a.urgencia || a.lote.localeCompare(b.lote));
}

// One hour of the week. `colores` is the view used as reality (the real one, or a forecast view when projecting).
// cfg: { conPlan, aprobacion, decisiones }, where decisiones is an object or a function of the hour returning
// { noAntesDe: {lote: h}, prioridad: {lote: desdeH}, fijo: {camion: lote}, evitar: {lote: Set of segment indices} }
export function paso(mundo, est, h, colores, creencia, cfg) {
  const hd = h % 24;
  const planActivo = cfg.conPlan && h >= cfg.aprobacion;
  // Decisions may depend on the hour: a change asked on Saturday must not rewrite Thursday.
  const dec = (typeof cfg.decisiones === 'function' ? cfg.decisiones(h) : cfg.decisiones) ?? {};
  const evento = mundo.evento(colores);

  // 1. Trucks coming back.
  for (const c of est.camiones) {
    if (c.viaje && c.viaje.vuelve <= h) {
      const e = est.lotes[c.viaje.i];
      e.viaje -= c.viaje.carga;
      e.entregado += c.viaje.carga;
      c.viaje = null;
    }
  }

  // 2. Lots that lose or recover their way out, and silo bags.
  mundo.lotes.forEach((lote, i) => {
    const e = est.lotes[i];
    const sale = mundo.tieneSalida(colores, lote, h);
    if (!sale && e.sinSalidaDesde === null) {
      e.sinSalidaDesde = h;
      if (e.campo + e.bolsa > 0) est.avisos.push({ h, tipo: 'sin_salida', lote: lote.id, toneladas: e.campo });
      // With the plan running the producer is warned in time: what is left goes into the silo bag.
      if (planActivo && lote.silobolsa && e.campo > 0 && h >= evento.inicio) {
        est.avisos.push({ h, tipo: 'embolsar', lote: lote.id, toneladas: e.campo });
        e.bolsa += e.campo;
        e.campo = 0;
        e.embolsadoEn = h;
      }
    } else if (sale && e.sinSalidaDesde !== null) {
      e.sinSalidaDesde = null;
      if (e.campo + e.bolsa > 0) est.avisos.push({ h, tipo: 'con_salida', lote: lote.id });
    }
  });

  // 3. When the rain stops, the balance of the storm is frozen.
  if (h === evento.fin) {
    for (const e of est.lotes) {
      e.aTiempo = e.entregado + e.viaje;
      e.riesgo = e.campo;
    }
  }

  // 4. Dispatch.
  if (hd < PLAN.horaDesde || hd >= PLAN.horaHasta) return est;
  // Trucks the coordinator assigned to a lot choose first, so the other trucks do not take its last loads.
  const libres = est.camiones.filter((c) => !c.viaje).sort((x, y) => Boolean(dec.fijo?.[y.id]) - Boolean(dec.fijo?.[x.id]));
  if (!libres.length) return est;

  let orden;
  if (planActivo) {
    orden = urgencias(mundo, est, h, creencia);
    const forzados = orden.filter((u) => dec.prioridad?.[u.lote] !== undefined && h >= dec.prioridad[u.lote]);
    orden = [...forzados, ...orden.filter((u) => !forzados.includes(u))];
  } else {
    // Normal rhythm: the programme of the week, in order, without bringing anything forward.
    orden = mundo.lotes
      .map((lote, i) => ({ lote: lote.id, i, dia: lote.dia_programado }))
      .filter((u) => u.dia <= mundo.dia(h) && est.lotes[u.i].campo + est.lotes[u.i].bolsa > 0)
      .sort((a, b) => a.dia - b.dia || a.lote.localeCompare(b.lote));
  }
  orden = orden.filter((u) => !(dec.noAntesDe?.[u.lote] > h));

  const enUso = () => est.camiones.filter((c) => c.viaje).length;
  const enLote = (i) => est.camiones.filter((c) => c.viaje && c.viaje.i === i).length;
  const tope = planActivo ? est.camiones.length : PLAN.camionesRitmoNormal;
  const rutas = new Map();
  const rutaDe = (u) => {
    if (!rutas.has(u.i)) rutas.set(u.i, mundo.ruta(colores, mundo.lotes[u.i], h, dec.evitar?.[u.lote]));
    return rutas.get(u.i);
  };

  for (const c of libres) {
    if (enUso() >= tope) break;
    const fijo = dec.fijo?.[c.id];
    const candidatos = fijo ? [...orden.filter((u) => u.lote === fijo), ...orden.filter((u) => u.lote !== fijo)] : orden;
    for (const u of candidatos) {
      const e = est.lotes[u.i];
      if (e.campo + e.bolsa <= 0) continue;
      if (enLote(u.i) >= PLAN.maxCamionesPorLote && u.lote !== fijo) continue;
      const r = rutaDe(u);
      if (!r) continue;
      const dur = duracionViaje(r.km);
      if (hd + dur > PLAN.horaHasta) continue;
      const carga = Math.min(PLAN.capacidadT, e.campo + e.bolsa);
      const deCampo = Math.min(carga, e.campo);
      e.campo -= deCampo;
      e.bolsa -= carga - deCampo;
      e.viaje += carga;
      const lote = mundo.lotes[u.i];
      const viaje = {
        n: est.viajes.length, camion: c.id, lote: lote.id, i: u.i, sale: h, vuelve: h + dur,
        km: r.km, tramos: r.tramos, amarillos: r.amarillos, carga,
        alternativa: !mismosTramos(r, { tramos: lote.habitual }),
      };
      c.viaje = viaje;
      est.viajes.push(viaje);
      break;
    }
  }
  return est;
}

// Totals of a state. They always add up to the initial tonnes.
export function contadores(mundo, est, h) {
  const s = { campo: 0, bolsa: 0, viaje: 0, entregado: 0, aTiempo: 0, riesgo: 0 };
  for (const e of est.lotes) {
    s.campo += e.campo;
    s.bolsa += e.bolsa;
    s.viaje += e.viaje;
    s.entregado += e.entregado;
    s.aTiempo += e.aTiempo ?? e.entregado + e.viaje;
    s.riesgo += e.riesgo ?? e.campo;
  }
  s.total = s.campo + s.bolsa + s.viaje + s.entregado;
  s.despues = h >= mundo.evento(mundo.real).fin ? s.entregado + s.viaje - s.aTiempo : 0;
  s.sin_salida = est.lotes.filter((e) => e.sinSalidaDesde !== null && e.campo + e.bolsa > 0).length;
  return s;
}

// Runs the week (or a part of it) with the real weather. Returns one snapshot per hour.
// cfg.decisiones may also carry `eventos`: [{ h, aplicar(dec, mundo) }] applied when their hour comes.
export function correrSemana(mundo, cfg, hasta = mundo.n - 1) {
  const config = { conPlan: true, aprobacion: PLAN.horaAprobacion, decisiones: {}, ...cfg };
  const est = estadoInicial(mundo);
  const historia = [];
  for (let h = 0; h <= hasta; h++) {
    paso(mundo, est, h, mundo.real, mundo.creencia(h), config);
    historia.push({ h, est: clonar(est), cont: contadores(mundo, est, h) });
  }
  return { config, historia, final: historia.at(-1) };
}

// What the plan looks like from hour h on, if the weather behaves as the planner believes.
export function proyectar(mundo, est0, h0, creencia, cfg) {
  const config = { conPlan: true, aprobacion: PLAN.horaAprobacion, decisiones: {}, ...cfg };
  const est = clonar(est0);
  est.viajes = [];
  est.avisos = [];
  for (let h = h0 + 1; h < mundo.n; h++) paso(mundo, est, h, creencia, creencia, config);
  const fin = mundo.evento(creencia).fin;
  return mundo.lotes.map((lote, i) => {
    const antes = est0.lotes[i];
    const viajes = est.viajes.filter((v) => v.i === i);
    const antesDelFin = viajes.filter((v) => v.sale < fin);
    const saca = antesDelFin.reduce((s, v) => s + v.carga, 0);
    const pendiente = antes.campo + antes.bolsa - saca;
    const corte = mundo.corte(creencia, lote, h0);
    let accion = 'sacar';
    if (antes.campo + antes.bolsa === 0) accion = 'listo';
    else if (pendiente > 0 && saca === 0) accion = lote.silobolsa ? 'embolsar' : 'esperar';
    else if (pendiente > 0) accion = lote.silobolsa ? 'sacar_y_embolsar' : 'sacar_y_esperar';
    return {
      lote: lote.id, productor: lote.productor, silobolsa: lote.silobolsa,
      en_campo: antes.campo + antes.bolsa, saca_t: saca, queda_t: Math.max(0, pendiente), accion,
      primer_viaje: viajes[0]?.sale ?? null, ultimo_viaje: antesDelFin.at(-1)?.sale ?? null,
      dias: [...new Set(antesDelFin.map((v) => mundo.dia(v.sale)))],
      corte_previsto: corte === Infinity ? null : corte,
      despues: viajes.filter((v) => v.sale >= fin).reduce((s, v) => s + v.carga, 0),
    };
  });
}

// Differences between two projections, lot by lot.
export function compararPlanes(antes, despues) {
  return despues
    .map((d, i) => ({ d, a: antes[i] }))
    .filter(({ d, a }) => d.accion !== a.accion || d.saca_t !== a.saca_t || d.dias.join() !== a.dias.join())
    .map(({ d, a }) => ({ lote: d.lote, productor: d.productor, antes: a, despues: d }));
}
