// Week strip: today and the following days (2 by default, up to 7). Rain per hour, the traffic light of
// the whole zone per hour, the moments and the playhead. "Today" is the day of the simulated clock, or
// the real date with the live forecast in "Hoy" mode.
import { COLOR } from './mapa.js';
import { esTierra } from '../motor/semaforo.js';

const DIAS = ['Jue 28', 'Vie 29', 'Sáb 30', 'Dom 31', 'Lun 1', 'Mar 2', 'Mié 3', 'Jue 4'];
export const SIGUIENTES = { porDefecto: 2, minimo: 2, maximo: 7 };

const fechaCorta = (fecha) => {
  const s = new Date(`${fecha}T12:00:00`).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric' }).replace(/[.,]/g, '');
  return s[0].toUpperCase() + s.slice(1);
};
const mm = (v) => `${v.toLocaleString('es-AR', { maximumFractionDigits: 1 })} mm`;

export class Franja {
  constructor(lienzo, control) {
    this.lienzo = lienzo;
    this.control = control;
    this.ctx = lienzo.getContext('2d');
    this.siguientes = SIGUIENTES.porDefecto; // not saved: every page load starts with today + 2
    this.ventana = null; // hours on screen: { desde, horas }
    const m = control.mundo;
    // Share of earth kilometres per colour, for every hour of the week.
    this.resumen = m.horas.map((_, h) => m.resumenColores(h));
    this.maxLluvia = Math.max(...m.celdas[0].lluvia, 10);
    lienzo.addEventListener('click', (e) => {
      const h = this.horaEn(e.clientX);
      if (h === null) return;
      // In "Hoy" the strip chooses the hour of the forecast.
      if (control.hoy) this.alElegirHoy?.(h);
      else control.irA(h);
    });
    new ResizeObserver(() => this.dibujar()).observe(lienzo);
  }

  // The hour under a horizontal position of the screen (null while there are no hours to choose).
  horaEn(clientX) {
    if (!this.ventana) return null;
    const r = this.lienzo.getBoundingClientRect();
    const { desde, horas } = this.ventana;
    const f = Math.max(0, Math.min(1, (clientX - r.left - this.margen) / (r.width - 2 * this.margen)));
    return desde + f * (horas - 1);
  }

  // How many days after today the strip shows.
  mostrar(n) {
    this.siguientes = Math.max(SIGUIENTES.minimo, Math.min(SIGUIENTES.maximo, Math.round(n) || SIGUIENTES.porDefecto));
    this.dibujar();
  }

  // The colour band changes when a truck driver report changes a segment.
  actualizarResumen() {
    const m = this.control.mundo;
    this.resumen = m.horas.map((_, h) => m.resumenColores(h));
  }

  dibujar() {
    const { lienzo, ctx, control } = this;
    const dpr = window.devicePixelRatio || 1;
    const W = lienzo.clientWidth;
    const H = lienzo.clientHeight;
    if (!W || !H) return;
    if (lienzo.width !== W * dpr || lienzo.height !== H * dpr) {
      lienzo.width = W * dpr;
      lienzo.height = H * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    this.margen = 14;
    if (control.hoy) return this.#dibujarHoy(W, H);

    const m = control.mundo;
    const hAhora = control.h;
    const hoy = Math.floor(hAhora / 24);
    // The simulated week ends on Thursday 4: close to the end there are fewer days to show.
    const dias = Math.min(this.siguientes + 1, DIAS.length - hoy);
    const creida = m.creencia(hAhora).lluvia[0];
    this.#dibujarHoras(W, H, {
      desde: hoy * 24,
      etiquetas: DIAS.slice(hoy, hoy + dias).map((texto) => ({ texto })),
      lluvia: (h) => (h <= hAhora ? m.celdas[0].lluvia[h] : creida[h]),
      resumen: (h) => this.resumen[h],
      ahora: hAhora,
      cabezal: control.t,
      maxLluvia: this.maxLluvia,
      momentos: control.momentos,
    });
  }

  // One column per day, with hourly rain, the colour band and the playhead.
  #dibujarHoras(W, H, v) {
    const { ctx, control } = this;
    const nh = v.etiquetas.length * 24;
    const fin = v.desde + nh;
    this.ventana = { desde: v.desde, horas: nh };
    const paso = (W - 2 * this.margen) / nh;
    const x = (h) => this.margen + (h - v.desde + 0.5) * paso;
    const borde = (d) => this.margen + d * 24 * paso;
    const yBase = H - 26;
    const alto = yBase - 36;

    ctx.font = '11px system-ui, sans-serif';
    ctx.textBaseline = 'top';
    v.etiquetas.forEach((e, d) => {
      const x0 = borde(d);
      const ancho = 24 * paso;
      ctx.fillStyle = d % 2 ? 'rgba(255,255,255,0.025)' : 'rgba(255,255,255,0.055)';
      ctx.fillRect(x0, 0, ancho, H);
      if (v.sinNombres) return; // in "Hoy" the names are buttons over the chart
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, 0, ancho - 2, H);
      ctx.clip();
      ctx.fillStyle = d === 0 ? '#e8eef8' : '#8a97ab';
      let nombre = d === 0 && ancho >= 90 ? `Hoy · ${e.texto}` : e.texto;
      // A cut label reads as another date ("Sáb 28" as "Sáb 2"): in narrow columns, only the number.
      if (ctx.measureText(nombre).width > ancho - 7) nombre = nombre.split(" ").at(-1);
      ctx.fillText(e.detalle && ancho >= 100 ? `${nombre} · ${e.detalle}` : nombre, x0 + 5, 4);
      ctx.restore();
    });

    // Rain: solid for what already fell, hollow for what is expected from now on.
    for (let h = v.desde; h < fin; h++) {
      const valor = v.lluvia(h);
      if (!valor) continue;
      const a = Math.min(alto, (valor / v.maxLluvia) * alto);
      const ancho = Math.max(1, paso - 0.6);
      if (h <= v.ahora) {
        ctx.fillStyle = '#5fb2f0';
        ctx.fillRect(x(h) - paso / 2, yBase - a, ancho, a);
      } else {
        ctx.strokeStyle = 'rgba(95,178,240,0.75)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x(h) - paso / 2 + 0.5, yBase - a + 0.5, Math.max(1, paso - 1.2), a);
      }
    }

    // Traffic light of the zone, hour by hour (dim after the playhead; in "Hoy" the forecast is what
    // is being looked at, so it stays readable).
    for (let h = v.desde; h < fin; h++) {
      const r = v.resumen(h);
      let y = yBase + 4;
      ctx.globalAlpha = h <= v.ahora ? 1 : v.alfaFuturo ?? 0.22;
      for (const [pct, color] of [[r.rojo, COLOR.rojo], [r.amarillo, COLOR.amarillo], [r.verde, COLOR.verde]]) {
        const a = (pct / 100) * 14;
        ctx.fillStyle = color;
        ctx.fillRect(x(h) - paso / 2, y, paso + 0.4, a);
        y += a;
      }
    }
    ctx.globalAlpha = 1;

    // Moments.
    for (const mo of v.momentos) {
      if (mo.h === null || mo.h < v.desde || mo.h >= fin) continue;
      ctx.fillStyle = control.disparados.has(mo.id) ? '#e8eef8' : 'rgba(232,238,248,0.45)';
      ctx.beginPath();
      ctx.arc(x(mo.h), 24, mo.pausa ? 4.5 : 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // The whole day selected in "Hoy": its column is framed and there is no playhead.
    if (v.diaElegido !== undefined) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(borde(v.diaElegido) + 1, 1, 24 * paso - 3, H - 2);
      return;
    }

    // Playhead.
    const px = x(v.cabezal);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, 18);
    ctx.lineTo(px, H - 2);
    ctx.stroke();
  }

  // Colour share of every forecast hour, computed once per live query.
  #resumenHoy(hoy) {
    if (!hoy.resumenHoras) {
      const { tramos } = this.control.mundo;
      const tierra = tramos.map((t, k) => k).filter((k) => esTierra(tramos[k].clase));
      const total = tierra.reduce((s, k) => s + tramos[k].km, 0);
      hoy.resumenHoras = hoy.datos.horas.map((_, h) => {
        const km = [0, 0, 0];
        for (const k of tierra) km[hoy.sims[k].color[h]] += tramos[k].km;
        return { verde: (km[0] / total) * 100, amarillo: (km[1] / total) * 100, rojo: (km[2] / total) * 100 };
      });
    }
    return hoy.resumenHoras;
  }

  #dibujarHoy(W, H) {
    const hoy = this.control.hoy;
    if (!hoy.colores) return this.#dibujarHoyDiario(W, H);

    const { horas, celdas } = hoy.datos;
    const fecha = horas[hoy.ahora].slice(0, 10);
    const desde = horas.indexOf(`${fecha}T00:00`);
    const dias = Math.min(this.siguientes + 1, Math.floor((horas.length - desde) / 24));
    const lluvia = celdas[0].lluvia;
    const resumen = this.#resumenHoy(hoy);
    this.#dibujarHoras(W, H, {
      desde,
      etiquetas: Array.from({ length: dias }, (_, d) => {
        const h0 = desde + d * 24;
        return { texto: fechaCorta(horas[h0].slice(0, 10)), detalle: mm(lluvia.slice(h0, h0 + 24).reduce((s, x) => s + x, 0)) };
      }),
      lluvia: (h) => lluvia[h],
      resumen: (h) => resumen[h],
      ahora: hoy.ahora,
      cabezal: this.momentoHoy?.()?.hora ?? hoy.ahora,
      diaElegido: this.momentoHoy?.()?.hora === null ? this.momentoHoy().dia : undefined,
      alfaFuturo: 0.75,
      sinNombres: true,
      // Same scale for any number of days, so the bars do not change size when the range does.
      maxLluvia: Math.max(5, ...lluvia.slice(desde, desde + (SIGUIENTES.maximo + 1) * 24)),
      momentos: [],
    });
  }

  // Without the hourly forecast (saved copy) there are only daily millimetres: no colour band.
  #dibujarHoyDiario(W, H) {
    const { ctx, control } = this;
    this.ventana = null;
    const ahora = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short' }).format(new Date());
    const dias = control.hoy.lluvia.dias.filter((d) => d.fecha >= ahora).slice(0, this.siguientes + 1);
    const max = Math.max(10, ...dias.map((d) => d.mm));
    const paso = (W - 2 * this.margen) / Math.max(1, dias.length);
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    dias.forEach((d, i) => {
      const cx = this.margen + paso * (i + 0.5);
      const a = (d.mm / max) * (H - 46);
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.025)' : 'rgba(255,255,255,0.055)';
      ctx.fillRect(this.margen + paso * i, 0, paso, H);
      ctx.fillStyle = '#5fb2f0';
      ctx.fillRect(cx - paso * 0.28, H - 22 - a, paso * 0.56, Math.max(d.mm > 0 ? 2 : 0, a));
      ctx.fillStyle = '#8a97ab';
      ctx.fillText(fechaCorta(d.fecha), cx, H - 18);
      ctx.fillStyle = '#e8eef8';
      ctx.fillText(mm(d.mm), cx, Math.max(2, H - 38 - a));
    });
    ctx.textAlign = 'left';
  }
}
