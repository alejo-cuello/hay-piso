// "Hoy" mode on the week strip, its only control: the day names choose a whole day (the worst state of
// each road), the chart chooses an hour (click, drag or arrow keys), and one line says what is on
// screen. It only chooses the moment; main.js paints the map and the cards.
import { numero } from '../motor/consultas.js';

const mayuscula = (s) => s[0].toUpperCase() + s.slice(1);
const hhmm = (iso) => iso.slice(11, 16);
const pct = (v) => (v > 0 && v < 1 ? '<1%' : `${Math.round(v)}%`);
const escapar = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function crearFranjaPronostico({ caja, lienzo, franja, alElegir }) {
  const linea = caja.querySelector('[data-franja-resumen]');
  const pista = caja.querySelector('[data-franja-pista]');
  const botones = caja.querySelector('[data-franja-botones]');
  const desliza = caja.querySelector('[data-franja-desliza]');
  let p = null;
  let aviso = null;
  let momento = null;

  const nombre = (i) => (i === 0 ? 'Hoy' : mayuscula(p.nombreDia(i)));
  // Days the strip is showing: the viewer can shorten it with "Días después de hoy".
  const visibles = () => Math.min(p.dias.length, franja.siguientes + 1);
  const ultimaVisible = () => p.dias[visibles() - 1].hasta;

  function elegir(nuevo) {
    momento = nuevo;
    pintar();
    alElegir(momento);
  }

  function irAHora(h) {
    if (p) elegir(p.momentoDeHora(Math.min(h, ultimaVisible())));
  }

  // One button over each column, aligned with the chart.
  function armarBotones() {
    const n = visibles();
    pista.style.setProperty('--columnas', n);
    botones.innerHTML = '';
    for (const d of p.dias.slice(0, n)) {
      const b = document.createElement('button');
      b.type = 'button';
      const mm = `${numero(d.lluvia_mm, 1)} mm`;
      b.innerHTML = `<b>${d.i === 0 ? `Hoy<i> · ${mayuscula(p.nombreDia(0))}</i>` : nombre(d.i)}</b><span>${mm}</span>`;
      b.title = `${nombre(d.i)}: ${mm} de lluvia en Arteaga. Ver el peor estado ${d.i === 0 ? 'desde ahora' : 'del día'}`;
      b.setAttribute('aria-label', b.title);
      b.addEventListener('click', () => elegir({ dia: d.i, hora: null }));
      botones.appendChild(b);
    }
  }

  function pintar() {
    const d = p.dias[momento.dia];
    const porHora = momento.hora !== null;
    const cuando = porHora
      ? `${nombre(momento.dia)} ${hhmm(p.horas[momento.hora])}${momento.hora === p.ahora ? ' (ahora)' : ''}`
      : `${nombre(momento.dia)} · peor ${momento.dia === 0 ? `desde las ${hhmm(p.horas[d.desde])}` : 'del día'}`;
    const lluvia = porHora ? `${numero(p.datos.celdas[0].lluvia[momento.hora], 1)} mm en la hora` : `${numero(d.lluvia_mm, 1)} mm`;
    const r = p.porcentajes(momento);
    const sinSalida = p.lotesSinSalida(momento);
    const lotes = sinSalida.length ? `${sinSalida.length} ${sinSalida.length === 1 ? 'lote' : 'lotes'} sin salida` : 'Todos los lotes con salida';
    const nombres = sinSalida.length ? `Sin salida: ${sinSalida.map((l) => l.productor).join(', ')}` : '';
    linea.innerHTML = `
      ${aviso ? `<span class="aviso" title="${escapar(aviso)}">${escapar(aviso)}</span>` : ''}
      <b>${cuando}</b>
      <span>${lluvia}</span>
      <span><i class="verde"></i>Se pasa ${pct(r.verde)}</span>
      <span><i class="amarillo"></i>Dudoso ${pct(r.amarillo)}</span>
      <span><i class="rojo"></i>Cortado ${pct(r.rojo)}</span>
      <span class="lotes${sinSalida.length ? ' hay' : ''}"${nombres ? ` title="${escapar(nombres)}" aria-label="${escapar(`${lotes}. ${nombres}`)}"` : ''}>${lotes}</span>`;
    [...botones.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === momento.dia && !porHora)));
    [...botones.children].forEach((b, i) => b.classList.toggle('contiene', i === momento.dia && porHora));
    const h = porHora ? momento.hora : d.desde;
    lienzo.setAttribute('aria-valuemin', String(p.ahora));
    lienzo.setAttribute('aria-valuemax', String(ultimaVisible()));
    lienzo.setAttribute('aria-valuenow', String(h));
    lienzo.setAttribute('aria-valuetext', cuando);
  }

  // Dragging over the chart goes through the hours. With a finger the swipe moves the strip sideways,
  // so there a tap chooses (the click that franja.js already handles).
  let arrastrando = false;
  const alArrastrar = (e) => franja.horaEn(e.clientX) !== null && irAHora(franja.horaEn(e.clientX));
  lienzo.addEventListener('pointerdown', (e) => {
    if (!p || e.pointerType === 'touch' || e.button !== 0) return;
    arrastrando = true;
    lienzo.setPointerCapture(e.pointerId);
    alArrastrar(e);
  });
  lienzo.addEventListener('pointermove', (e) => arrastrando && alArrastrar(e));
  for (const fin of ['pointerup', 'pointercancel']) lienzo.addEventListener(fin, () => (arrastrando = false));

  // Keyboard: left and right move one hour, Home goes back to now.
  lienzo.addEventListener('keydown', (e) => {
    if (!p || !['ArrowLeft', 'ArrowRight', 'Home'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Home') return irAHora(p.ahora);
    const [desde] = p.rango(momento);
    // From a whole day, the first arrow shows its first hour.
    const paso = momento.hora === null ? 0 : e.key === 'ArrowRight' ? 1 : -1;
    return irAHora(desde + paso);
  });

  function modoTeclado(si) {
    if (si) {
      lienzo.tabIndex = 0;
      lienzo.setAttribute('role', 'slider');
      lienzo.setAttribute('aria-label', 'Hora del pronóstico (flechas izquierda y derecha)');
    } else {
      for (const a of ['tabindex', 'role', 'aria-label', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext']) lienzo.removeAttribute(a);
    }
  }

  return {
    get momento() {
      return momento;
    },
    irAHora,
    // hoy: what Control.cargarHoy() returned. It opens on the current hour.
    abrir(hoy) {
      p = hoy.pronostico ?? null;
      // A saved or old answer is said out loud: those colours are not the live ones.
      aviso = hoy.datos.aviso ?? null;
      linea.hidden = false;
      botones.innerHTML = '';
      desliza.scrollLeft = 0;
      if (!p) {
        momento = null;
        linea.innerHTML = `<span class="aviso suelto">${escapar(`${aviso ?? ''} Sin la lluvia por hora no se puede calcular el estado de los caminos: el mapa no muestra el de hoy.`.trim())}</span>`;
        return;
      }
      botones.hidden = false;
      armarBotones();
      modoTeclado(true);
      elegir(p.momentoDeHora(p.ahora));
    },
    // The number of days on the strip changed: a moment that no longer shows goes back to now.
    alCambiarDias() {
      if (!p) return;
      armarBotones();
      if (momento.dia >= visibles()) elegir(p.momentoDeHora(p.ahora));
      else pintar();
    },
    cerrar() {
      p = null;
      momento = null;
      aviso = null;
      linea.hidden = true;
      linea.innerHTML = '';
      botones.hidden = true;
      botones.innerHTML = '';
      pista.style.removeProperty('--columnas');
      desliza.scrollLeft = 0;
      modoTeclado(false);
    },
  };
}
