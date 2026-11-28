// Week strip: rain per hour, the traffic light of the whole zone per hour, the moments and the playhead.
import { COLOR } from './mapa.js';

const DIAS = ['Jue 28', 'Vie 29', 'Sáb 30', 'Dom 31', 'Lun 1', 'Mar 2', 'Mié 3', 'Jue 4'];

export class Franja {
  constructor(lienzo, control) {
    this.lienzo = lienzo;
    this.control = control;
    this.ctx = lienzo.getContext('2d');
    const m = control.mundo;
    // Share of earth kilometres per colour, for every hour of the week.
    this.resumen = m.horas.map((_, h) => m.resumenColores(h));
    this.maxLluvia = Math.max(...m.celdas[0].lluvia, 10);
    lienzo.addEventListener('click', (e) => {
      if (control.hoy) return;
      const r = lienzo.getBoundingClientRect();
      control.irA(((e.clientX - r.left - this.margen) / (r.width - 2 * this.margen)) * (m.n - 1));
    });
    new ResizeObserver(() => this.dibujar()).observe(lienzo);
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
    const n = m.n;
    const x = (h) => this.margen + (h / (n - 1)) * (W - 2 * this.margen);
    const ancho = (W - 2 * this.margen) / (n - 1);
    const yBase = H - 26;
    const alto = yBase - 22;
    const hAhora = control.h;
    const real = m.celdas[0].lluvia;
    const creida = m.creencia(hAhora).lluvia[0];

    ctx.font = '11px system-ui, sans-serif';
    ctx.textBaseline = 'top';
    for (let d = 0; d < 8; d++) {
      ctx.fillStyle = d % 2 ? 'rgba(255,255,255,0.025)' : 'rgba(255,255,255,0.055)';
      ctx.fillRect(x(d * 24), 0, x(d * 24 + 24) - x(d * 24), H);
      ctx.fillStyle = Math.floor(hAhora / 24) === d ? '#e8eef8' : '#8a97ab';
      ctx.fillText(DIAS[d], x(d * 24) + 5, 4);
    }

    // Rain: solid for what already fell, hollow for what the planner expects from now on.
    for (let h = 0; h < n; h++) {
      const pasado = h <= hAhora;
      const v = pasado ? real[h] : creida[h];
      if (!v) continue;
      const a = Math.min(alto, (v / this.maxLluvia) * alto);
      if (pasado) {
        ctx.fillStyle = '#5fb2f0';
        ctx.fillRect(x(h) - ancho / 2, yBase - a, Math.max(1, ancho - 0.6), a);
      } else {
        ctx.strokeStyle = 'rgba(95,178,240,0.75)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x(h) - ancho / 2 + 0.5, yBase - a + 0.5, Math.max(1, ancho - 1.2), a);
      }
    }

    // Traffic light of the zone, hour by hour (dim after the playhead).
    for (let h = 0; h < n; h++) {
      const r = this.resumen[h];
      let y = yBase + 4;
      ctx.globalAlpha = h <= hAhora ? 1 : 0.22;
      for (const [pct, color] of [[r.rojo, COLOR.rojo], [r.amarillo, COLOR.amarillo], [r.verde, COLOR.verde]]) {
        const a = (pct / 100) * 14;
        ctx.fillStyle = color;
        ctx.fillRect(x(h) - ancho / 2, y, ancho + 0.4, a);
        y += a;
      }
    }
    ctx.globalAlpha = 1;

    // Moments.
    for (const mo of control.momentos) {
      if (mo.h === null) continue;
      const hecho = control.disparados.has(mo.id);
      ctx.fillStyle = hecho ? '#e8eef8' : 'rgba(232,238,248,0.45)';
      ctx.beginPath();
      if (mo.pausa) ctx.arc(x(mo.h), 22, 4.5, 0, Math.PI * 2);
      else ctx.arc(x(mo.h), 22, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Playhead.
    const px = x(control.t);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, 16);
    ctx.lineTo(px, H - 2);
    ctx.stroke();
  }

  #dibujarHoy(W, H) {
    const { ctx, control } = this;
    const dias = control.hoy.lluvia.dias;
    const max = Math.max(10, ...dias.map((d) => d.mm));
    const paso = (W - 2 * this.margen) / dias.length;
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
      ctx.fillText(new Date(`${d.fecha}T12:00:00`).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric' }), cx, H - 18);
      ctx.fillStyle = '#e8eef8';
      ctx.fillText(`${d.mm.toLocaleString('es-AR')} mm`, cx, Math.max(2, H - 38 - a));
    });
    ctx.textAlign = 'left';
  }
}
