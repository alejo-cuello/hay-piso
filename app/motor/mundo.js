// The world the engine works on: network, weather, forecasts, lots and trucks, plus the "views" of the
// weather (what really happened, and what was known at a given moment). Runs in Node and in the browser.

import { simular, humedadRelativa, explicar, horasParaVerde, AMARILLO, ROJO, VERDE } from './semaforo.js';
import { crearGrafo, distancias, rutaLote } from './ruteo.js';

export const HORAS_DIA = 24;
const HORAS_CONCENTRA = 12; // rain in progress: hours in which the 48-hour forecast is assumed to fall
const HORAS_REANCLA = 3; // rain in progress: the view is rebuilt with the observed rain every 3 hours

export class Mundo {
  // datos: { tramos: [properties], geometrias: [[lon, lat]...], clima, pronosticos, lotes: { acopio, flota, lotes } }
  constructor(datos, P) {
    this.P = P;
    this.tramos = datos.tramos;
    this.geometrias = datos.geometrias;
    this.horas = datos.clima.horas;
    this.n = this.horas.length;
    this.celdas = datos.clima.celdas.map((c) => ({
      ...c,
      humRel: c.humedad.map((h) => humedadRelativa(h, c.hum_base, c.hum_sat)),
    }));
    this.pronosticos = datos.pronosticos;
    this.dias = [...new Set(this.horas.map((t) => t.slice(0, 10)))];
    this.grafo = crearGrafo(this.tramos);
    this.porId = new Map(this.tramos.map((t, k) => [t.id, k]));
    this.acopio = datos.lotes.acopio;
    this.acopioNodo = this.grafo.indice.get(this.acopio.nodo);
    this.flota = datos.lotes.flota;
    this.lotes = datos.lotes.lotes.map((l) => ({
      ...l,
      k: this.porId.get(l.tramo_acceso),
      habitual: l.ruta_habitual.map((id) => this.porId.get(id)),
    }));
    this.localidades = datos.localidades ?? [];
    this.reportes = []; // truck driver answers: { k, desde, hasta, color, texto, chofer }
    this.version = 0; // grows with every report, so callers can drop their own caches
    this.vistas = new Map();
    this.real = this.#crearVista('real', this.celdas.map((c) => c.lluvia), this.celdas.map((c) => c.humRel));
    // Mean rain of the zone per hour: used to detect that it started raining.
    this.lluviaMedia = this.horas.map((_, i) => this.celdas.reduce((s, c) => s + c.lluvia[i], 0) / this.celdas.length);
  }

  #crearVista(id, lluvia, humRel) {
    const v = { id, lluvia, humRel, sims: null, cols: new Map(), arboles: new Map(), alcance: new Map() };
    this.vistas.set(id, v);
    return v;
  }

  #sims(v) {
    if (!v.sims) v.sims = this.tramos.map((t) => simular(t, v.lluvia[t.celda], v.humRel[t.celda], this.P));
    return v.sims;
  }

  dia(h) {
    return Math.floor(h / HORAS_DIA);
  }

  // What was known at the start of day d: real weather before it, that day's forecast after it.
  vistaDia(d) {
    const id = `dia${d}`;
    if (this.vistas.has(id)) return this.vistas.get(id);
    const h0 = d * HORAS_DIA;
    const pron = this.pronosticos.emisiones[this.dias[d]].horaria;
    const lluvia = this.celdas.map((c, ci) => c.lluvia.map((v, i) => (i < h0 ? v : pron[ci][i] ?? 0)));
    const humRel = this.celdas.map((c) => c.humRel.map((v, i) => (i < h0 ? v : h0 > 0 ? c.humRel[h0 - 1] : c.humRel[0])));
    return this.#crearVista(id, lluvia, humRel);
  }

  // "Rain in progress" rule: once it is raining, the engine stops trusting the hourly shape of the
  // forecast and assumes that everything forecast for the next 48 hours falls within the next 12.
  vistaEnCurso(h) {
    const id = `curso${h}`;
    if (this.vistas.has(id)) return this.vistas.get(id);
    const pron = this.pronosticos.emisiones[this.dias[this.dia(h)]].horaria;
    const lluvia = this.celdas.map((c, ci) => {
      let total = 0;
      for (let i = h + 1; i <= h + 48 && i < this.n; i++) total += pron[ci][i] ?? 0;
      return c.lluvia.map((v, i) => (i <= h ? v : i <= h + HORAS_CONCENTRA ? total / HORAS_CONCENTRA : 0));
    });
    const humRel = this.celdas.map((c) => c.humRel.map((v, i) => (i <= h ? v : c.humRel[h])));
    return this.#crearVista(id, lluvia, humRel);
  }

  // Hours at which the engine refreshes the "rain in progress" view: from the hour it starts raining
  // (zone mean of 0.5 mm or more), every 3 hours, until the first midnight whose forecast announces
  // less than 5 mm for the day.
  anclasLluvia() {
    if (this._anclas) return this._anclas;
    const inicio = this.lluviaMedia.findIndex((v) => v >= 0.5);
    const anclas = [];
    if (inicio >= 0) {
      let fin = this.n;
      for (let h = (this.dia(inicio) + 1) * HORAS_DIA; h < this.n; h += HORAS_DIA) {
        const pron = this.pronosticos.emisiones[this.dias[this.dia(h)]].horaria;
        let previsto = 0;
        for (let i = h; i < h + 24 && i < this.n; i++) previsto += this.celdas.reduce((s, _, ci) => s + (pron[ci][i] ?? 0), 0) / this.celdas.length;
        if (previsto < 5) {
          fin = h;
          break;
        }
      }
      this._finLluvia = fin;
      for (let h = inicio; h < fin; h += HORAS_REANCLA) anclas.push(h);
    }
    // Without rain in the series both marks stay at Infinity and the "rain in progress" view is never used.
    this._inicioLluvia = inicio >= 0 ? inicio : Infinity;
    this._finLluvia ??= inicio >= 0 ? this.n : Infinity;
    this._anclas = anclas;
    return anclas;
  }

  get inicioLluvia() {
    this.anclasLluvia();
    return this._inicioLluvia;
  }

  get finLluvia() {
    this.anclasLluvia();
    return this._finLluvia;
  }

  // Rain event of a view, from its own rain: first and last hour with a zone mean of 0.5 mm or more.
  // The plan uses the event of the view it is working on, so a projection never looks at the real rain.
  evento(v) {
    if (v.evento) return v.evento;
    let inicio = Infinity;
    let fin = Infinity;
    for (let i = 0; i < this.n; i++) {
      let s = 0;
      for (const serie of v.lluvia) s += serie[i];
      if (s / v.lluvia.length >= 0.5) {
        if (inicio === Infinity) inicio = i;
        fin = i;
      }
    }
    v.evento = { inicio, fin };
    return v.evento;
  }

  // The view the planner believes at hour h.
  creencia(h) {
    const anclas = this.anclasLluvia();
    if (h >= this.inicioLluvia && h < this.finLluvia) {
      let ancla = anclas[0];
      for (const a of anclas) if (a <= h) ancla = a;
      return this.vistaEnCurso(ancla);
    }
    return this.vistaDia(this.dia(h));
  }

  // ---- Colours
  // Engine colour of segment k at hour h in a view, before truck driver reports.
  colorMotor(v, k, h) {
    return this.#sims(v)[k].color[h];
  }

  // All colours at hour h (Uint8Array), with truck driver reports applied.
  colores(v, h) {
    let c = v.cols.get(h);
    if (c) return c;
    const sims = this.#sims(v);
    c = new Uint8Array(this.tramos.length);
    for (let k = 0; k < c.length; k++) c[k] = sims[k].color[h];
    for (const r of this.reportes) if (h >= r.desde && h < r.hasta) c[r.k] = r.color;
    v.cols.set(h, c);
    return c;
  }

  color(v, k, h) {
    return this.colores(v, h)[k];
  }

  // A truck driver says whether a doubtful segment can be used. The answer holds while the engine keeps
  // that segment yellow; when the engine changes its own colour, the engine rules again.
  reportar(k, h, pasa, extra = {}) {
    const sims = this.#sims(this.real);
    let hasta = h;
    while (hasta < this.n && sims[k].color[hasta] === AMARILLO) hasta++;
    if (hasta === h) hasta = Math.min(this.n, h + 6);
    const r = { k, desde: h, hasta, color: pasa ? VERDE : ROJO, pasa, ...extra };
    this.reportes = this.reportes.filter((x) => !(x.k === k && x.desde >= h));
    for (const x of this.reportes) if (x.k === k && x.hasta > h) x.hasta = h;
    this.reportes.push(r);
    this.#invalidar(h);
    return r;
  }

  quitarReportesDesde(h) {
    this.reportes = this.reportes.filter((x) => x.desde < h);
    this.#invalidar(0);
  }

  #invalidar(desde) {
    for (const v of this.vistas.values()) {
      for (const m of [v.cols, v.arboles, v.alcance]) for (const h of [...m.keys()]) if (h >= desde) m.delete(h);
    }
    this.version++;
  }

  // ---- Routes
  arbol(v, h) {
    let a = v.arboles.get(h);
    if (!a) {
      const c = this.colores(v, h);
      a = distancias(this.grafo, this.acopioNodo, (k) => c[k]);
      v.arboles.set(h, a);
    }
    return a;
  }

  // Route from the depot to a lot at hour h, or null. `evitar` is an optional Set of segment indices.
  ruta(v, lote, h, evitar) {
    const c = this.colores(v, h);
    const colorDe = (k) => c[k];
    if (evitar && evitar.size) return rutaLote(this.grafo, this.acopioNodo, lote.k, colorDe, evitar);
    return rutaLote(this.grafo, this.acopioNodo, lote.k, colorDe, null, this.arbol(v, h));
  }

  // Cheap reachability (no distances): which nodes can be reached from the depot at hour h.
  #alcance(v, h) {
    let visto = v.alcance.get(h);
    if (visto) return visto;
    const c = this.colores(v, h);
    const g = this.grafo;
    visto = new Uint8Array(g.n);
    const pila = [this.acopioNodo];
    visto[this.acopioNodo] = 1;
    while (pila.length) {
      const n = pila.pop();
      for (const k of g.ady[n]) {
        if (c[k] === ROJO) continue;
        const otro = g.a[k] === n ? g.b[k] : g.a[k];
        if (!visto[otro]) {
          visto[otro] = 1;
          pila.push(otro);
        }
      }
    }
    v.alcance.set(h, visto);
    return visto;
  }

  tieneSalida(v, lote, h) {
    if (this.colores(v, h)[lote.k] === ROJO) return false;
    const visto = this.#alcance(v, h);
    // The lot sits on its access segment: it is enough that one of the two ends can be reached.
    return Boolean(visto[this.grafo.a[lote.k]] || visto[this.grafo.b[lote.k]]);
  }

  // First hour from `desde` at which the lot has no way out in view v (Infinity when it never happens).
  corte(v, lote, desde) {
    for (let h = desde; h < this.n; h++) if (!this.tieneSalida(v, lote, h)) return h;
    return Infinity;
  }

  // First hour from `desde` at which the lot has a way out again (Infinity when it does not within the week).
  reapertura(v, lote, desde) {
    for (let h = desde; h < this.n; h++) if (this.tieneSalida(v, lote, h)) return h;
    return Infinity;
  }

  // Nearest town to the middle of a segment: { nombre, km }, or null without town data.
  cercaDe(k) {
    if (!this.localidades.length) return null;
    const g = this.geometrias[k];
    const [lon, lat] = g[Math.floor(g.length / 2)];
    let mejor = null;
    for (const l of this.localidades) {
      const dx = (l.lon - lon) * 111.32 * Math.cos((lat * Math.PI) / 180);
      const dy = (l.lat - lat) * 110.57;
      const km = Math.hypot(dx, dy);
      if (!mejor || km < mejor.km) mejor = { nombre: l.nombre, km };
    }
    return mejor;
  }

  // ---- Explanations
  explicar(k, h, v = this.real) {
    const t = this.tramos[k];
    const celda = { ...this.celdas[t.celda], lluvia: v.lluvia[t.celda], humRel: v.humRel[t.celda] };
    const e = explicar(t, h, this.#sims(v)[k], celda, this.P);
    const reporte = this.reportes.find((r) => r.k === k && h >= r.desde && h < r.hasta);
    if (reporte) {
      e.color_motor = e.color;
      e.color = reporte.pasa ? 'verde' : 'rojo';
      e.reporte = { hora: this.horas[reporte.desde], chofer: reporte.chofer ?? null, pasa: reporte.pasa, texto: reporte.texto ?? null };
      e.motivo = `${reporte.chofer ?? 'Un camionero'} avisó que ${reporte.pasa ? 'se pasa' : 'no se pasa'}. ${e.motivo}`;
    }
    const hv = horasParaVerde(t, h, this.#sims(v)[k], celda, this.P);
    e.horas_para_verde = hv;
    e.historial = this.reportes.filter((r) => r.k === k).map((r) => ({ hora: this.horas[r.desde], chofer: r.chofer ?? null, pasa: r.pasa, texto: r.texto ?? null }));
    return e;
  }

  // Retained water of a segment for every hour, with its thresholds: what the detail card draws.
  serie(k, v = this.real) {
    const s = this.#sims(v)[k];
    return {
      retenida: s.retenida,
      umbralAmarillo: this.P.umbralAmarillo * s.firmeza,
      umbralRojo: this.P.umbralRojo * s.firmeza,
      salidaAmarillo: this.P.salidaAmarillo * s.firmeza,
    };
  }

  // Share of earth kilometres per colour at hour h.
  resumenColores(h, v = this.real) {
    const c = this.colores(v, h);
    const km = [0, 0, 0];
    this.tramos.forEach((t, k) => {
      if (t.clase === 'tierra' || t.clase === 'tierra_inferida' || t.clase === 'ripio') km[c[k]] += t.km;
    });
    const total = km[0] + km[1] + km[2];
    return { verde: (km[0] / total) * 100, amarillo: (km[1] / total) * 100, rojo: (km[2] / total) * 100, km_tierra: total };
  }
}

// Builds the input of `new Mundo()` from the files of the data contract.
export function datosDesdeArchivos({ tramosGeojson, clima, pronosticos, lotes }) {
  return {
    tramos: tramosGeojson.features.map((f) => f.properties),
    geometrias: tramosGeojson.features.map((f) => f.geometry.coordinates),
    clima,
    pronosticos,
    lotes,
  };
}
