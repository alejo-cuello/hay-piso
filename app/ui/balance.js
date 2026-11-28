// "Balance" window: the three tonne counters with what each one counts, the total, and the detail by lot
// (folded until asked for). The clock keeps running behind it and the numbers follow it.
// The counters themselves are written by main.js; this file opens and closes the window and draws the table.
import { numero } from '../motor/consultas.js';

const t = (n) => `${numero(n)} t`;
const escapar = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Tonnes of each lot split like the counters: same state, same hour and same freezing at the end of the storm.
export function detallePorLote(control, h) {
  const fin = control.mundo.finLluvia;
  const ahora = control.semana.historia[h].est.lotes;
  const alTerminar = h >= fin ? control.semana.historia[fin].est.lotes : null;
  return control.mundo.lotes.map((lote, i) => {
    const e = ahora[i];
    return {
      productor: lote.productor,
      total: lote.toneladas,
      riesgo: e.riesgo ?? e.campo,
      aTiempo: e.aTiempo ?? e.entregado + e.viaje,
      bolsa: (alTerminar?.[i] ?? e).bolsa,
    };
  });
}

export function crearBalance({ control, boton, dialogo }) {
  const detalle = dialogo.querySelector('details');
  const cuerpo = dialogo.querySelector('[data-detalle]');
  const pie = dialogo.querySelector('[data-detalle-total]');
  const momento = dialogo.querySelector('[data-balance-momento]');
  const total = dialogo.querySelector('[data-balance-total]');

  const fila = (nombre, f) => `<tr><th scope="row">${escapar(nombre)}</th><td>${t(f.total)}</td><td>${t(f.riesgo)}</td><td>${t(f.aTiempo)}</td><td>${t(f.bolsa)}</td></tr>`;

  // dia: the long name of the simulated day, as the top bar writes it.
  function actualizar(h, dia) {
    momento.textContent = `${dia}, ${String(h % 24).padStart(2, '0')}:00`;
    total.textContent = `Cosecha total: ${t(control.contadores.total)} en ${control.mundo.lotes.length} lotes.`;
    const filas = detallePorLote(control, h);
    cuerpo.innerHTML = filas.map((f) => fila(f.productor, f)).join('');
    const suma = (k) => filas.reduce((s, f) => s + f[k], 0);
    pie.innerHTML = fila('Total', { total: suma('total'), riesgo: suma('riesgo'), aTiempo: suma('aTiempo'), bolsa: suma('bolsa') });
  }

  const cerrar = () => dialogo.open && dialogo.close();

  boton.addEventListener('click', () => {
    detalle.open = false; // the detail starts folded every time
    dialogo.showModal();
    dialogo.scrollTop = 0;
  });
  dialogo.querySelector('[data-balance-cerrar]').addEventListener('click', cerrar);
  // A click on the dimmed background lands on the dialog itself (its content fills it completely).
  dialogo.addEventListener('click', (e) => {
    if (e.target === dialogo) cerrar();
  });

  return { actualizar, cerrar };
}
