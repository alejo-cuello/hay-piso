// Simulation controller: the clock, the decisions and the state the interface draws.
import { Mundo, datosDesdeArchivos } from './motor/mundo.js';
import { PARAMETROS } from './motor/parametros.js';
import { PLAN, correrSemana } from './motor/plan.js';
import { MOMENTOS } from './motor/momentos.js';
import { simular, humedadRelativa, esTierra } from './motor/semaforo.js';
import { Pronostico } from './motor/pronostico.js';

// The clock is slow on purpose: a person has to see the roads change and the trucks move.
const VELOCIDAD_NORMAL = 1.5; // simulated hours per second while playing
const SEGUNDOS_SALTO = 4; // "next event" aims at this duration...
const VELOCIDAD_SALTO_MAX = 3.5; // ...but never runs faster than this (hours per second)
const FRENO_POR_CAMBIO = 6; // slow motion: an hour in which 6% of the earth kilometres change colour runs at half speed
const FRENO_MAXIMO = 5; // an hour is never slowed down more than this many times
export const RITMOS = [1, 2, 4]; // speed chosen by the user, multiplies everything above

export class Control {
  constructor() {
    this.oyentes = new Map();
    this.t = 0; // simulated hour, with decimals while playing
    this.h = 0;
    this.reproduciendo = false;
    this.velocidad = VELOCIDAD_NORMAL;
    this.ritmo = 1;
    this._cambio = { version: -1, valores: [] };
    this.destino = null;
    this.disparados = new Set();
    this.planAprobado = false;
    this.decisiones = []; // { desde, tipo: 'mover' | 'camion' | 'evitar', ... }
    this.pendiente = null; // decision the AI is waiting for: { tipo, resolver(valor), porDefecto }
    this.seleccion = null;
    this.hoy = null; // live mode data, or null while in the simulated week
    this._ultimo = 0;
  }

  on(evento, fn) {
    if (!this.oyentes.has(evento)) this.oyentes.set(evento, []);
    this.oyentes.get(evento).push(fn);
  }

  emitir(evento, dato) {
    for (const fn of this.oyentes.get(evento) ?? []) fn(dato);
  }

  async cargar() {
    const leer = async (f) => {
      const r = await fetch(`data/${f}`);
      if (!r.ok) throw new Error(`No se pudo leer ${f}`);
      return r.json();
    };
    const [tramosGeojson, clima, pronosticos, lotes, agua, localidades] = await Promise.all(
      ['tramos.geojson', 'clima.json', 'pronosticos.json', 'lotes.json', 'agua.geojson', 'localidades.json'].map(leer),
    );
    this.preparar({ tramosGeojson, clima, pronosticos, lotes, agua, localidades });
  }

  // Builds the engine from the data files already parsed (the tests call this directly).
  preparar({ tramosGeojson, clima, pronosticos, lotes, agua, localidades }) {
    tramosGeojson.features.forEach((f, k) => (f.id = k));
    this.geojson = { tramos: tramosGeojson, agua, localidades: localidades?.localidades ?? [] };
    this.mundo = new Mundo({ ...datosDesdeArchivos({ tramosGeojson, clima, pronosticos, lotes }), localidades: this.geojson.localidades }, PARAMETROS);
    this.momentos = MOMENTOS;
    this.sinPlan = correrSemana(this.mundo, { conPlan: false });
    this.recalcular();
  }

  // ---- Plan
  decisionesEn(h) {
    const d = { noAntesDe: {}, prioridad: {}, fijo: {}, evitar: {} };
    for (const x of this.decisiones) {
      if (x.desde > h) continue;
      if (x.tipo === 'mover') {
        d.noAntesDe[x.lote] = x.dia * 24;
        d.prioridad[x.lote] = x.dia * 24;
      } else if (x.tipo === 'camion') d.fijo[x.camion] = x.lote;
      else if (x.tipo === 'evitar') d.evitar[x.lote] = new Set([...(d.evitar[x.lote] ?? []), ...x.tramos]);
    }
    return d;
  }

  recalcular() {
    // Without an approved plan the week still runs with the coordinator's decisions and the truck
    // driver reports; `sinPlan` stays as the untouched baseline for the comparison.
    const intervenida = this.planAprobado || this.decisiones.length || this.mundo.reportes.length;
    this.semana = intervenida
      ? correrSemana(this.mundo, { conPlan: this.planAprobado, aprobacion: PLAN.horaAprobacion, decisiones: (h) => this.decisionesEn(h) })
      : this.sinPlan;
    this.emitir('plan');
    this.emitir('hora', this.h);
  }

  decidir(decision) {
    this.decisiones.push({ desde: this.h, ...decision });
    this.recalcular();
  }

  get estado() {
    return this.semana.historia[this.h].est;
  }

  get contadores() {
    return this.semana.historia[this.h].cont;
  }

  get contadoresSinPlan() {
    return this.sinPlan.historia[this.h].cont;
  }

  // ---- Clock
  iniciar() {
    this._ultimo = performance.now();
    // Animation frames drive the clock; the timer keeps it moving when the browser pauses frames
    // (a tab in the background). Time is measured, so both sources can run together.
    const tic = () => {
      const ahora = performance.now();
      // Capped so a tab that was asleep does not jump half a week; hours are still processed one by one.
      const dt = Math.min(1.2, (ahora - this._ultimo) / 1000);
      this._ultimo = ahora;
      if (this.reproduciendo && !this.hoy && dt > 0) this.avanzar(dt);
    };
    const cuadro = () => {
      tic();
      requestAnimationFrame(cuadro);
    };
    requestAnimationFrame(cuadro);
    setInterval(tic, 100);
  }

  // Share of earth kilometres (0 to 100) that change colour when hour h starts.
  cambioEn(h) {
    const m = this.mundo;
    if (this._cambio.version !== m.version) this._cambio = { version: m.version, valores: [] };
    const v = this._cambio.valores;
    if (v[h] === undefined) {
      if (h <= 0 || h >= m.n) v[h] = 0;
      else {
        const a = m.colores(m.real, h - 1);
        const b = m.colores(m.real, h);
        let cambia = 0;
        let total = 0;
        m.tramos.forEach((t, k) => {
          if (!esTierra(t.clase)) return;
          total += t.km;
          if (a[k] !== b[k]) cambia += t.km;
        });
        v[h] = (cambia / total) * 100;
      }
    }
    return v[h];
  }

  // Hours per second right now: the base speed, the user's pace, and slow motion when the map is changing.
  velocidadEn(h) {
    const freno = Math.min(FRENO_MAXIMO, 1 + this.cambioEn(h + 1) / FRENO_POR_CAMBIO);
    return (this.velocidad * this.ritmo) / freno;
  }

  avanzar(dt) {
    const fin = this.mundo.n - 1;
    let resto = dt;
    while (resto > 0 && this.reproduciendo) {
      if (this.h >= fin) {
        this.t = fin;
        this.pausar();
        break;
      }
      const v = this.velocidadEn(this.h);
      const hastaLaHora = (this.h + 1 - this.t) / v;
      if (resto < hastaLaHora) {
        this.t += v * resto;
        break;
      }
      resto -= hastaLaHora;
      this.h += 1;
      this.t = this.h;
      this.emitir('hora', this.h);
      if (this.alLlegar(this.h)) break;
    }
    this.emitir('cuadro', this.t);
  }

  cambiarRitmo() {
    this.ritmo = RITMOS[(RITMOS.indexOf(this.ritmo) + 1) % RITMOS.length];
    this.emitir('reloj');
  }

  // Fires the moments of this hour. Returns true when the clock has to stop here.
  alLlegar(h) {
    let parar = false;
    for (const m of this.momentos) {
      if (m.h !== h || this.disparados.has(m.id)) continue;
      this.disparados.add(m.id);
      this.emitir('momento', m);
      if (m.pausa) parar = true;
    }
    if (this.destino !== null && h >= this.destino) parar = true;
    if (parar) this.pausar();
    return parar;
  }

  reproducir() {
    if (this.hoy) return;
    this.resolverPendiente();
    this.velocidad = VELOCIDAD_NORMAL;
    this.destino = null;
    this.reproduciendo = true;
    this._ultimo = performance.now();
    this.emitir('avanza');
    this.emitir('reloj');
  }

  pausar() {
    this.reproduciendo = false;
    this.destino = null;
    this.velocidad = VELOCIDAD_NORMAL;
    this.emitir('reloj');
  }

  proximaParada() {
    return this.momentos.find((m) => m.pausa && m.h !== null && m.h > this.h && !this.disparados.has(m.id)) ?? null;
  }

  // "Next event": takes the default answer if the AI was waiting, then runs fast to the next stop.
  siguienteEvento() {
    if (this.hoy) return;
    this.resolverPendiente();
    const m = this.proximaParada();
    if (!m) {
      if (this.h >= this.mundo.n - 1 || this.disparados.has('balance')) this.emitir('pedir_hoy');
      else {
        this.destino = this.mundo.n - 1;
        this.velocidad = Math.min(VELOCIDAD_SALTO_MAX, Math.max(VELOCIDAD_NORMAL, (this.destino - this.t) / SEGUNDOS_SALTO));
        this.reproduciendo = true;
        this._ultimo = performance.now();
        this.emitir('avanza');
      }
      this.emitir('reloj');
      return;
    }
    this.destino = m.h;
    this.velocidad = Math.min(VELOCIDAD_SALTO_MAX, Math.max(VELOCIDAD_NORMAL, (m.h - this.t) / SEGUNDOS_SALTO));
    this.reproduciendo = true;
    this._ultimo = performance.now();
    this.emitir('avanza');
    this.emitir('reloj');
  }

  // Jump to an hour by hand (click on the week strip). Moments in between are not replayed.
  irA(h) {
    if (this.hoy) return;
    this.resolverPendiente();
    this.pausar();
    this.h = Math.max(0, Math.min(this.mundo.n - 1, Math.round(h)));
    this.t = this.h;
    for (const m of this.momentos) if (m.h !== null && m.h < this.h) this.disparados.add(m.id);
    this.emitir('hora', this.h);
    this.emitir('cuadro', this.t);
  }

  reiniciar() {
    this.hoy = null;
    this.pendiente = null;
    this.planAprobado = false;
    this.decisiones = [];
    this.disparados.clear();
    this.mundo.quitarReportesDesde(0);
    this.seleccion = null;
    this.h = 0;
    this.t = 0;
    this.reproduciendo = false;
    this.recalcular();
    this.emitir('reinicio');
    this.emitir('reloj');
    this.emitir('cuadro', 0);
  }

  // ---- Decisions the AI waits for
  esperar(tipo, porDefecto, resolver) {
    this.pendiente = { tipo, porDefecto, resolver };
    this.emitir('pendiente', this.pendiente);
  }

  resolver(valor) {
    const p = this.pendiente;
    if (!p) return;
    this.pendiente = null;
    this.emitir('pendiente', null);
    p.resolver(valor);
  }

  resolverPendiente() {
    if (this.pendiente) this.resolver(this.pendiente.porDefecto);
  }

  aprobarPlan(si) {
    this.planAprobado = si;
    this.recalcular();
  }

  reportar(k, pasa, extra) {
    const r = this.mundo.reportar(k, this.h, pasa, extra);
    this.recalcular();
    return r;
  }

  seleccionar(sel) {
    this.seleccion = sel;
    this.emitir('seleccion', sel);
  }

  // ---- Live mode: today's colours from the live forecast, with the same traffic light.
  async cargarHoy() {
    const r = await fetch('api/hoy');
    const datos = await r.json();
    const hoy = { datos, colores: null, ahora: null, resumen: null };
    if (datos.celdas) {
      const m = this.mundo;
      const ahoraIso = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'short' }).format(new Date()).replace(' ', 'T').slice(0, 13) + ':00';
      let i = datos.horas.indexOf(ahoraIso);
      if (i < 0) i = Math.min(datos.horas.length - 1, 7 * 24);
      const humRel = datos.celdas.map((c, ci) => c.humedad.map((v) => (v === null ? 0 : humedadRelativa(v, m.celdas[ci].hum_base, m.celdas[ci].hum_sat))));
      const sims = m.tramos.map((t) => simular(t, datos.celdas[t.celda].lluvia, humRel[t.celda], m.P));
      hoy.ahora = i;
      hoy.sims = sims;
      hoy.pronostico = new Pronostico(m, datos, sims, humRel, i);
      hoy.colores = (h) => {
        const c = new Uint8Array(m.tramos.length);
        for (let k = 0; k < c.length; k++) c[k] = sims[k].color[h];
        return c;
      };
      const km = [0, 0, 0];
      m.tramos.forEach((t, k) => esTierra(t.clase) && (km[sims[k].color[i]] += t.km));
      const total = km[0] + km[1] + km[2];
      // First forecast hour in which at least 5% of the earth kilometres are red.
      let primerCorte = null;
      // Same window as the map: from now to the end of the seventh day after today.
      for (let h = i; h <= hoy.pronostico.ultima && primerCorte === null; h++) {
        let rojo = 0;
        m.tramos.forEach((t, k) => esTierra(t.clase) && sims[k].color[h] === 2 && (rojo += t.km));
        if (rojo / total >= 0.05) primerCorte = datos.horas[h];
      }
      hoy.resumen = {
        verde: (km[0] / total) * 100, amarillo: (km[1] / total) * 100, rojo: (km[2] / total) * 100,
        lluvia_7_dias_mm: Math.round(datos.celdas[0].lluvia.slice(0, i + 1).reduce((s, v) => s + v, 0) * 10) / 10,
        primer_corte_previsto: primerCorte,
      };
    }
    const d = datos.diario;
    const idx = d.precipitation_sum.findIndex((v) => v >= 5);
    const max = Math.max(...d.precipitation_sum);
    hoy.lluvia = {
      proxima: idx >= 0 ? { fecha: d.time[idx], mm: d.precipitation_sum[idx], probabilidad: d.precipitation_probability_max?.[idx] ?? null } : null,
      maxima: { fecha: d.time[d.precipitation_sum.indexOf(max)], mm: max },
      dias: d.time.map((f, k) => ({ fecha: f, mm: d.precipitation_sum[k], probabilidad: d.precipitation_probability_max?.[k] ?? null })),
    };
    this.pausar();
    this.hoy = hoy;
    this.emitir('hoy', hoy);
    return hoy;
  }

  salirDeHoy() {
    this.hoy = null;
    this.emitir('hoy', null);
    this.emitir('hora', this.h);
    this.emitir('cuadro', this.t);
  }
}
