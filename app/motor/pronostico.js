// "Hoy" mode: what the roads and the lots look like from now to the end of the seventh day after today,
// with the live hourly forecast. Same traffic light and same routing as the simulated week: nothing here
// decides a colour, it only reads the series that `simular()` produced. Pure, runs in Node and in the browser.
//
// A moment is { dia, hora }. dia: 0 is today, 7 the last day. hora: index in the hourly series, or null
// for the whole day. The whole day shows the worst state of each road; today counts from the current hour.

import { explicar, esTierra, ROJO, AMARILLO, VERDE } from './semaforo.js';
import { distancias, rutaLote } from './ruteo.js';

export const DIAS_SIGUIENTES = 7;

export class Pronostico {
  // datos: the answer of /api/hoy with hourly series. sims: simular() of every segment over those hours.
  // humRel: relative soil moisture per cell and hour. ahora: index of the current hour.
  constructor(mundo, datos, sims, humRel, ahora) {
    this.mundo = mundo;
    this.datos = datos;
    this.sims = sims;
    this.humRel = humRel;
    this.ahora = ahora;
    this.horas = datos.horas;
    const hoy0 = Math.floor(ahora / 24) * 24; // the series starts at midnight
    const n = Math.min(DIAS_SIGUIENTES + 1, Math.floor((this.horas.length - hoy0) / 24));
    const lluvia = datos.celdas[0].lluvia; // central cell: Arteaga
    this.dias = Array.from({ length: n }, (_, i) => {
      const desde = hoy0 + i * 24;
      return {
        i,
        fecha: this.horas[desde].slice(0, 10),
        desde: Math.max(desde, ahora), // the past is not part of the forecast
        hasta: desde + 23,
        inicio: desde, // midnight
        lluvia_mm: lluvia.slice(desde, desde + 24).reduce((s, v) => s + v, 0),
      };
    });
    this.ultima = this.dias.at(-1).hasta;
    this._colores = new Map();
    this._salidas = new Map();
  }

  // The moment that contains hour h, kept inside the window.
  momentoDeHora(h) {
    const hora = Math.max(this.ahora, Math.min(this.ultima, Math.round(h)));
    return { dia: Math.floor((hora - this.dias[0].inicio) / 24), hora };
  }

  // First and last hour that the moment covers.
  rango(m) {
    if (m.hora !== null) return [m.hora, m.hora];
    const d = this.dias[m.dia];
    return [d.desde, d.hasta];
  }

  // Colour of every segment in the moment: the worst one of its hours.
  colores(m) {
    const [a, b] = this.rango(m);
    const clave = `${a}-${b}`;
    let c = this._colores.get(clave);
    if (!c) {
      c = new Uint8Array(this.mundo.tramos.length);
      for (let k = 0; k < c.length; k++) {
        for (let h = a; h <= b; h++) if (this.sims[k].color[h] > c[k]) c[k] = this.sims[k].color[h];
      }
      this._colores.set(clave, c);
    }
    return c;
  }

  // Share of earth kilometres per colour, as drawn in the moment.
  porcentajes(m) {
    const c = this.colores(m);
    const km = [0, 0, 0];
    this.mundo.tramos.forEach((t, k) => esTierra(t.clase) && (km[c[k]] += t.km));
    const total = km[VERDE] + km[AMARILLO] + km[ROJO];
    return { verde: (km[VERDE] / total) * 100, amarillo: (km[AMARILLO] / total) * 100, rojo: (km[ROJO] / total) * 100 };
  }

  // Distances from the depot with the colours of one hour (cached: lots and routes share it).
  #salida(h) {
    let s = this._salidas.get(h);
    if (!s) {
      const colorDe = (k) => this.sims[k].color[h];
      s = { colorDe, arbol: distancias(this.mundo.grafo, this.mundo.acopioNodo, colorDe) };
      this._salidas.set(h, s);
    }
    return s;
  }

  tieneSalida(lote, h) {
    const { colorDe, arbol } = this.#salida(h);
    if (colorDe(lote.k) === ROJO) return false;
    const g = this.mundo.grafo;
    // The lot sits on its access segment: it is enough that one of the two ends can be reached.
    return Number.isFinite(arbol.dist[g.a[lote.k]]) || Number.isFinite(arbol.dist[g.b[lote.k]]);
  }

  ruta(lote, h) {
    const { colorDe, arbol } = this.#salida(h);
    return rutaLote(this.mundo.grafo, this.mundo.acopioNodo, lote.k, colorDe, null, arbol);
  }

  // Hours of the moment in which the lot has no way out. Checked hour by hour: the worst-of-the-day map
  // mixes cuts of different hours and would isolate lots that never were.
  horasSinSalida(lote, m) {
    const [a, b] = this.rango(m);
    const lista = [];
    for (let h = a; h <= b; h++) if (!this.tieneSalida(lote, h)) lista.push(h);
    return lista;
  }

  lotesSinSalida(m) {
    return this.mundo.lotes.filter((l) => this.horasSinSalida(l, m).length > 0);
  }

  // The hour that best explains a road in the moment: its worst colour and, among those, the most water.
  horaDeReferencia(k, m) {
    const [a, b] = this.rango(m);
    const s = this.sims[k];
    let mejor = a;
    for (let h = a + 1; h <= b; h++) {
      if (s.color[h] > s.color[mejor] || (s.color[h] === s.color[mejor] && s.retenida[h] > s.retenida[mejor])) mejor = h;
    }
    return mejor;
  }

  // First hour after `desde`, inside the window, for which the test holds (null when there is none).
  primera(desde, cumple) {
    for (let h = desde + 1; h <= this.ultima; h++) if (cumple(h)) return h;
    return null;
  }

  // Everything the road card shows for hour h.
  explicar(k, h) {
    const t = this.mundo.tramos[k];
    const c = this.mundo.celdas[t.celda];
    const celda = { ...c, lluvia: this.datos.celdas[t.celda].lluvia, humedad: this.datos.celdas[t.celda].humedad, humRel: this.humRel[t.celda] };
    return explicar(t, h, this.sims[k], celda, this.mundo.P);
  }

  // What is expected for a road after hour h, with the forecast rain included.
  cambiosTramo(k, h) {
    const color = this.sims[k].color;
    if (color[h] === ROJO) {
      return { corte: null, pasa: this.primera(h, (i) => color[i] !== ROJO), verde: this.primera(h, (i) => color[i] === VERDE) };
    }
    return {
      corte: this.primera(h, (i) => color[i] === ROJO),
      pasa: null,
      verde: color[h] === AMARILLO ? this.primera(h, (i) => color[i] === VERDE) : null,
    };
  }

  // "dom 29" and "dom 29 a las 14:00".
  nombreDia(i) {
    const s = new Date(`${this.dias[i].fecha}T12:00:00`).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric' });
    return s.replace(/[.,]/g, '');
  }

  nombreHora(h) {
    const { dia } = this.momentoDeHora(Math.max(h, this.ahora));
    return `${dia === 0 ? 'hoy' : this.nombreDia(dia)} a las ${this.horas[h].slice(11, 16)}`;
  }
}
