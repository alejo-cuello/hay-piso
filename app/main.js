// Entry point: loads the data, builds the engine and wires the interface.
import { Control } from './control.js';
import { Mapa, COLOR, TIERRA } from './ui/mapa.js';
import { Franja } from './ui/franja.js';
import { Panel } from './ui/panel.js';
import { Chats } from './ui/chats.js';
import { Desplegables } from './ui/desplegables.js';
import { crearBalance } from './ui/balance.js';
import { selectorFondo } from './ui/satelite.js';
import { Asistente } from './ia/asistente.js';
import { SUGERIDAS } from './ia/respaldo.js';
import { nombreTramo } from './ia/acciones.js';
import { numero, estadoLotes } from './motor/consultas.js';
import { AMARILLO, esTierra } from './motor/semaforo.js';
import { etiquetaRuta } from './ui/mapa.js';

const $ = (s, raiz = document) => raiz.querySelector(s);
const DIAS_LARGOS = ['Jueves 28 de agosto', 'Viernes 29 de agosto', 'Sábado 30 de agosto', 'Domingo 31 de agosto', 'Lunes 1 de septiembre', 'Martes 2 de septiembre', 'Miércoles 3 de septiembre', 'Jueves 4 de septiembre'];
// The demo box writes the day as dd/mm.
const DIAS_DDMM = ['28/08', '29/08', '30/08', '31/08', '01/09', '02/09', '03/09', '04/09'];
const t = (n) => `${numero(n)} t`;
const escapar = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const control = new Control();
await control.cargar();
const { mundo } = control;

const mapa = new Mapa($('#mapa'), control);
mapa.lista.then(() => {
  if (control.hoy) return;
  mapa.lotes(control.estado, control.h);
  mapa.camiones(control.estado, control.t);
});
selectorFondo($('[data-selector-fondo]'), mapa, TIERRA);
const franja = new Franja($('#franja'), control);
$('[data-dias]').addEventListener('change', (e) => franja.mostrar(Number(e.target.value)));
const DIAS_CORTOS = ['jue 28', 'vie 29', 'sáb 30', 'dom 31', 'lun 1', 'mar 2', 'mié 3', 'jue 4'];
const chats = new Chats(
  { camionero: $('[data-chat="camionero"]'), productor: $('[data-chat="productor"]') },
  {
    // One contact per truck driver and per producer: every message goes to a person.
    camioneros: mundo.flota.map((c) => ({ id: c.id, nombre: c.chofer, detalle: `Camión ${c.numero} · ${c.capacidad_t} t` })),
    productores: mundo.lotes.map((l) => ({ id: l.id, nombre: l.productor, detalle: `Lote de ${t(l.toneladas)} · ${l.silobolsa ? 'con silobolsa' : 'sin silobolsa'}` })),
    hora: () => {
      const d = Math.floor(control.h / 24);
      return { dia: DIAS_CORTOS[d], diaLargo: DIAS_LARGOS[d], hora: `${String(control.h % 24).padStart(2, '0')}:00` };
    },
  },
);
const ui = { mapa, franja, chats, preguntarCamionero: (k, d) => asistente.preguntarCamionero(k, d) };
const panel = new Panel($('[data-ia]'), { alPreguntar: (q) => asistente.preguntar(q), sugeridas: SUGERIDAS });
ui.panel = panel;
const asistente = new Asistente(control, ui);
// Every block except the map folds away; only the drawing changes.
const desplegables = new Desplegables({ control, chats });
// On wide screens the open AI window floats over the map: the camera frames what stays visible.
const anchaPantalla = window.matchMedia('(min-width: 1181px)');
mapa.huecoDerecha = () => (anchaPantalla.matches && !desplegables.plegado('ia') ? $('[data-ia]').offsetWidth : 0);
// Closed blocks change the layout right after the map was created, and MapLibre skips its
// first size notice: tell it once, then set the opening view (5 km around Arteaga).
mapa.map.resize();
mapa.encuadrarInicio();

// ---- Demo controls: clock and demo buttons, behind the "Demo" floating button. Closed on every load;
// the keyboard shortcuts work either way.
const demoCaja = $('[data-demo]');
const demoBoton = $('[data-demo-boton]');
function mostrarDemo(si) {
  demoCaja.hidden = !si;
  demoBoton.setAttribute('aria-expanded', String(si));
  document.body.classList.toggle('demo-abierta', si);
}
demoBoton.addEventListener('click', () => mostrarDemo(demoCaja.hidden));
$('[data-demo-cerrar]').addEventListener('click', () => {
  mostrarDemo(false);
  demoBoton.focus();
});

// ---- The tonne counters live in the "Balance" window
const balance = crearBalance({ control, boton: $('[data-balance-boton]'), dialogo: $('[data-balance]') });

// ---- Top bar
const reloj = $('.reloj');
function pintarHora(h) {
  if (control.hoy) return;
  const cont = control.contadores;
  const sin = control.contadoresSinPlan;
  const fin = mundo.finLluvia;
  $('[data-dia]').textContent = DIAS_DDMM[Math.floor(h / 24)];
  $('[data-hora]').textContent = `${String(h % 24).padStart(2, '0')}:00`;
  const lluvia = mundo.celdas[0].lluvia[h];
  const acum = mundo.celdas[0].lluvia.slice(Math.max(0, h - 23), h + 1).reduce((s, v) => s + v, 0);
  reloj.classList.toggle('llueve', lluvia > 0);
  $('[data-clima]').textContent = lluvia > 0 ? `Llueve en Arteaga: ${numero(lluvia, 1)} mm en la última hora, ${numero(acum, 1)} en 24 horas` : acum > 0.5 ? `Sin lluvia ahora · ${numero(acum, 1)} mm en 24 horas en Arteaga` : 'Sin lluvia';

  $('[data-rot-riesgo]').textContent = h >= fin ? 'Quedaron en riesgo' : 'En riesgo';
  $('[data-riesgo]').textContent = t(cont.riesgo);
  $('[data-tiempo]').textContent = t(cont.aTiempo);
  $('[data-bolsa]').textContent = t(h >= fin ? control.semana.historia[fin].cont.bolsa : cont.bolsa);
  $('[data-riesgo-sin]').textContent = control.planAprobado ? `sin plan: ${t(sin.riesgo)}` : 'a ritmo normal';
  $('[data-tiempo-sin]').textContent = control.planAprobado ? `sin plan: ${t(sin.aTiempo)}` : '';
  $('[data-despues]').textContent = h >= fin ? `ya retiradas: ${t(cont.despues)}` : cont.sin_salida ? `${cont.sin_salida} lotes sin salida` : '';


  balance.actualizar(h, DIAS_LARGOS[Math.floor(h / 24)]);

  mapa.pintar(mundo.colores(mundo.real, h));
  mapa.lotes(control.estado, h);
  mapa.camiones(control.estado, control.t);
  if (control.seleccion) pintarFicha(control.seleccion);
}

function pintarReloj() {
  const b = $('[data-play]');
  // There is no play button on screen: this one only shows up, as "Pausar", while the clock is running.
  b.hidden = !control.reproduciendo;
  b.classList.toggle('activo', control.reproduciendo);
  // The speed button shows an icon and the chosen speed; its name says what the number is.
  $('[data-ritmo-valor]').textContent = `${control.ritmo}×`;
  $('[data-ritmo]').title = `Velocidad del reloj: ${control.ritmo}× (normal, doble o cuádruple)`;
  $('[data-ritmo]').setAttribute('aria-label', `Velocidad del reloj: ${control.ritmo}×`);
  const m = control.proximaParada();
  // While the AI waits, the button says which answer it will take.
  const porDefecto = { aprobar_plan: 'Aprobar y seguir →', respuesta_camionero: 'Responder y seguir →' }[control.pendiente?.tipo];
  $('[data-siguiente]').textContent = control.hoy ? 'Siguiente evento →' : porDefecto ?? (m ? 'Siguiente evento →' : control.disparados.has('balance') ? 'Ver hoy →' : 'Siguiente evento →');
  const pendiente = { aprobar_plan: 'La IA espera tu decisión. Si seguís, se aprueba el plan', respuesta_camionero: 'La IA espera al camionero. Si seguís, responde "No se pasa"' }[control.pendiente?.tipo];
  $('[data-proximo]').textContent = control.hoy ? 'Mapa de hoy con el pronóstico en vivo' : pendiente ?? (m ? `Próximo: ${m.dia} · ${m.titulo}` : 'Próximo: hoy, con el pronóstico en vivo');
}

// ---- Selection card
const ficha = $('[data-ficha]');
function pintarFicha(sel) {
  if (!sel || control.hoy) {
    ficha.hidden = true;
    if (!sel) {
      mapa.quitarResaltado();
      mapa.quitarRuta();
    }
    return;
  }
  const h = control.h;
  ficha.hidden = false;
  if (sel.tipo === 'tramo') {
    const e = mundo.explicar(sel.k, h);
    const color = { verde: COLOR.verde, amarillo: COLOR.amarillo, rojo: COLOR.rojo }[e.color];
    const esAmarillo = mundo.color(mundo.real, sel.k, h) === AMARILLO;
    const nombre = nombreTramo(mundo, sel.k).replace(/^(el|ese) /, '');
    const tr = mundo.tramos[sel.k];
    const etiqueta = { verde: 'se pasa', amarillo: 'dudoso', rojo: 'cortado' }[e.color];
    const titulo = `<h3><span class="color" style="background:${esTierra(tr.clase) ? color : COLOR.asfalto}"></span>${tr.ref ? `<span class="ruta-num${esTierra(tr.clase) ? '' : ' ruta-asfalto'}">${escapar(etiquetaRuta(tr.ref))}</span>` : ''}${escapar(nombre[0].toUpperCase() + nombre.slice(1))}<button type="button" data-cerrar aria-label="Cerrar">×</button></h3>`;
    let cuerpo;
    if (!esTierra(tr.clase)) {
      cuerpo = `<p class="estado-tramo">${tr.clase === 'urbano' ? 'Calle de pueblo' : 'Asfalto'} · ${numero(tr.km, 1)} km</p><div>${escapar(e.motivo)}</div>`;
    } else {
      // Gauge: the water the road holds against its yellow and red thresholds.
      const s = mundo.serie(sel.k);
      const tope = Math.max(s.umbralRojo * 1.7, e.agua_retenida_mm * 1.08, 1);
      const pct = (v) => `${Math.min(100, (v / tope) * 100).toFixed(1)}%`;
      // Sparkline: the same count over the whole week, with "now" marked.
      const W = 320;
      const H = 46;
      const maxSerie = Math.max(s.umbralRojo * 1.25, ...s.retenida);
      const y = (v) => (H - 2 - (v / maxSerie) * (H - 6)).toFixed(1);
      const puntos = Array.from(s.retenida, (v, i) => `${((i / (s.retenida.length - 1)) * W).toFixed(1)},${y(v)}`).join(' ');
      const xAhora = ((h / (s.retenida.length - 1)) * W).toFixed(1);
      const cruce = tr.cruza
        ? `Cruza ${{ river: 'un río', stream: 'un arroyo', canal: 'un canal', drain: 'un desagüe', ditch: 'una zanja' }[tr.agua_tipo] ?? 'un curso de agua'} ${{ puente: 'con puente', alcantarilla: 'por alcantarilla', sin_obra: 'sin puente' }[tr.agua_obra]}`
        : `A ${tr.agua_dist_m >= 1000 ? `${numero(tr.agua_dist_m / 1000, 1)} km` : `${tr.agua_dist_m} m`} del agua`;
      const tipo = tr.clase === 'ripio' ? 'Ripio' : { tertiary: 'Tierra · camino terciario', secondary: 'Tierra · camino secundario', unclassified: 'Tierra · camino rural', service: 'Tierra · acceso a campo', track: 'Tierra · huella' }[tr.cat] ?? 'Tierra';
      cuerpo = `
        <p class="estado-tramo"><b class="${e.color}">${etiqueta[0].toUpperCase() + etiqueta.slice(1)}</b> · retiene <b>${numero(e.agua_retenida_mm, 1)} mm</b> de agua · ${numero(tr.km, 1)} km</p>
        <div class="medidor" role="img" aria-label="Agua retenida ${numero(e.agua_retenida_mm, 1)} milímetros; dudoso desde ${numero(s.umbralAmarillo, 1)}; cortado desde ${numero(s.umbralRojo, 1)}">
          <span class="zona v" style="width:${pct(s.umbralAmarillo)}"></span><span class="zona a" style="width:calc(${pct(s.umbralRojo)} - ${pct(s.umbralAmarillo)})"></span><span class="zona r"></span>
          <span class="aguja" style="left:${pct(e.agua_retenida_mm)}"></span>
        </div>
        <div class="medidor-ref"><span style="left:${pct(s.umbralAmarillo)}">dudoso ${numero(s.umbralAmarillo, 0)}</span><span style="left:${pct(s.umbralRojo)}">cortado ${numero(s.umbralRojo, 0)} mm</span></div>
        <svg class="semana-tramo" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
          <line x1="0" x2="${W}" y1="${y(s.umbralRojo)}" y2="${y(s.umbralRojo)}" class="u-r"/><line x1="0" x2="${W}" y1="${y(s.umbralAmarillo)}" y2="${y(s.umbralAmarillo)}" class="u-a"/>
          <polyline points="${puntos}"/><line x1="${xAhora}" x2="${xAhora}" y1="0" y2="${H}" class="ahora"/>
        </svg>
        <div class="semana-ref"><span>jue 28</span><span>agua retenida en la semana</span><span>jue 4</span></div>
        <div class="chips"><span>${tipo}</span><span>${escapar(cruce)}</span><span>Pierde la mitad cada ${Math.round(e.vida_media_h * (1 + mundo.P.kHumedad * e.humedad_relativa))} h</span></div>
        <dl>
          <dt>Lluvia en 24 y 72 horas</dt><dd>${numero(e.lluvia_24h_mm, 1)} y ${numero(e.lluvia_72h_mm, 1)} mm</dd>
          <dt>Humedad del suelo</dt><dd>${numero(e.humedad_suelo, 3)} (antes, ${numero(e.humedad_antes, 3)})</dd>
          ${e.horas_para_verde ? `<dt>Vuelve a verde, si no llueve más</dt><dd>en unas ${e.horas_para_verde} horas</dd>` : ''}
        </dl>`;
    }
    ficha.innerHTML = `${titulo}${cuerpo}
      ${e.historial.length ? `<div class="historial">Historial: ${e.historial.map((x) => `${escapar(x.chofer ?? 'camionero')} dijo que ${x.pasa ? 'se pasa' : 'no se pasa'} (${x.hora.slice(8, 10)}/${x.hora.slice(5, 7)} ${x.hora.slice(11)})`).join('; ')}</div>` : ''}
      ${esAmarillo ? '<div class="acciones"><button type="button" data-preguntar>Preguntar al camionero</button></div>' : ''}`;
    mapa.resaltarTramo(sel.k);
    $('[data-preguntar]', ficha)?.addEventListener('click', () => asistente.preguntarCamionero(sel.k, null));
  } else {
    const l = estadoLotes(mundo, control.estado, h).find((x) => x.id === sel.id);
    const estado = l.en_campo + l.embolsado === 0 ? 'todo entregado' : l.tiene_salida ? (l.por_alternativa ? 'con salida por ruta alternativa' : 'con salida') : 'sin salida';
    ficha.innerHTML = `
      <h3><span class="color" style="background:${l.tiene_salida ? COLOR.verde : COLOR.rojo}"></span>Lote de ${escapar(l.productor)} · ${estado}<button type="button" data-cerrar aria-label="Cerrar">×</button></h3>
      <dl>
        <dt>En el campo</dt><dd>${t(l.en_campo)}${l.embolsado ? ` + ${t(l.embolsado)} en bolsa` : ''}</dd>
        <dt>Entregado</dt><dd>${t(l.entregado + l.en_viaje)} de ${t(l.toneladas)}</dd>
        <dt>Silobolsa</dt><dd>${l.silobolsa ? 'sí' : 'no'}</dd>
        <dt>Ruta</dt><dd>${l.tiene_salida ? `${numero(l.ruta_km, 1)} km${l.tramos_amarillos ? `, ${l.tramos_amarillos} tramos dudosos` : ''}` : `habitual de ${numero(l.ruta_habitual_km, 1)} km, cortada`}</dd>
        ${l.corte_previsto ? `<dt>Corte previsto</dt><dd>${l.corte_previsto}</dd>` : ''}
        ${l.reapertura_prevista ? `<dt>Reapertura prevista</dt><dd>${l.reapertura_prevista}</dd>` : ''}
        ${l.prioridad ? `<dt>Prioridad</dt><dd>${l.prioridad}° de la lista</dd>` : ''}
        ${l.camiones.length ? `<dt>Camiones</dt><dd>${l.camiones.join(', ')}</dd>` : ''}
      </dl>`;
    mapa.quitarResaltado();
  }
  $('[data-cerrar]', ficha).addEventListener('click', () => control.seleccionar(null));
}

// Key for the two routes, shown only while the usual route is drawn next to its alternative.
const claveRutas = $('[data-rutas-clave]');
mapa.alQuitarComparacion = () => (claveRutas.hidden = true);
const compararOriginal = mapa.compararRutas.bind(mapa);
mapa.compararRutas = (...args) => {
  compararOriginal(...args);
  claveRutas.hidden = false;
};

// ---- Moment banner
const cartel = $('[data-momento]');
let relojCartel;
function mostrarMomento(m) {
  cartel.hidden = false;
  cartel.innerHTML = `<small>${escapar(m.dia)}</small>${escapar(m.titulo)}`;
  clearTimeout(relojCartel);
  relojCartel = setTimeout(() => (cartel.hidden = true), 6000);
}

// ---- Live mode
async function irAHoy() {
  if (control.hoy) return;
  $('[data-hoy]').textContent = 'Consultando…';
  let hoy;
  try {
    hoy = await control.cargarHoy();
  } catch (e) {
    console.error(e);
    panel.mensaje({ de: 'ia' }).texto('No pude consultar el pronóstico en vivo. Probá de nuevo en un rato.');
    $('[data-hoy]').textContent = 'Hoy';
    return;
  }
  document.body.classList.add('modo-hoy');
  balance.cerrar(); // the week's tonnes do not apply to today
  $('[data-hoy]').textContent = 'Volver a la semana';
  const ahora = new Date();
  $('[data-dia]').textContent = ahora.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' });
  $('[data-hora]').textContent = ahora.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' });
  $('[data-clima]').textContent = hoy.datos.en_vivo ? 'Pronóstico en vivo de Open-Meteo' : 'Pronóstico guardado';
  // Today is another map: nothing selected, no route, the whole zone.
  control.seleccionar(null);
  mapa.quitarResaltado();
  mapa.quitarRuta();
  mapa.limpiarViajes();
  if (hoy.colores) {
    mapa.pintar(hoy.colores(hoy.ahora));
  }
  franja.dibujar();
  pintarReloj();
  control.disparados.add('hoy');
  asistente.alMomento(control.momentos.find((m) => m.id === 'hoy'));
  mostrarMomento(control.momentos.find((m) => m.id === 'hoy'));
}

function salirDeHoy() {
  document.body.classList.remove('modo-hoy');
  $('[data-hoy]').textContent = 'Hoy';
  control.salirDeHoy();
  pintarReloj();
  franja.dibujar();
}

// ---- Wiring
control.on('hora', (h) => {
  pintarHora(h);
  pintarReloj();
});
control.on('cuadro', (tt) => {
  if (control.hoy) return;
  mapa.camiones(control.estado, tt);
  franja.dibujar();
});
control.on('reloj', pintarReloj);
// Leaving a moment: close the card it opened and pull the camera back, so the next one starts from the
// whole zone instead of staying anchored on the last road.
control.on('avanza', () => {
  if (control.seleccion) control.seleccionar(null);
  mapa.quitarRuta();
  mapa.enfocarZona();
});
control.on('pendiente', pintarReloj);
control.on('plan', () => franja.actualizarResumen());
// The invitation to touch a road stays until the visitor does it once.
const invitacion = $('[data-invitacion]');
control.on('seleccion', (sel) => {
  pintarFicha(sel);
  if (sel?.deUsuario) invitacion.hidden = true;
});
invitacion.addEventListener('click', () => {
  // Shows what a click does, on the road closest to its threshold right now.
  const h = control.h;
  let mejor = null;
  mundo.lotes.forEach((l) => l.habitual.forEach((k) => {
    if (!esTierra(mundo.tramos[k].clase)) return;
    const e = mundo.explicar(k, h);
    const cerca = e.agua_retenida_mm / e.umbral_corte_mm;
    if (!mejor || cerca > mejor.cerca) mejor = { k, cerca };
  }));
  if (!mejor) return;
  control.seleccionar({ tipo: 'tramo', k: mejor.k, deUsuario: true });
  mapa.enfocarTramo(mejor.k);
});
control.on('momento', (m) => {
  mostrarMomento(m);
  asistente.alMomento(m);
});
control.on('pedir_hoy', irAHoy);
control.on('reinicio', () => {
  document.body.classList.remove('modo-hoy');
  $('[data-hoy]').textContent = 'Hoy';
  panel.limpiar();
  chats.limpiar();
  asistente.historial = [];
  cartel.hidden = true;
  mapa.quitarResaltado();
  mapa.quitarRuta();
  mapa.enfocarZona();
  invitacion.hidden = false;
  bienvenida();
});

$('[data-ritmo]').addEventListener('click', () => control.cambiarRitmo());
$('[data-play]').addEventListener('click', () => (control.reproduciendo ? control.pausar() : control.reproducir()));
$('[data-siguiente]').addEventListener('click', () => control.siguienteEvento());
$('[data-reiniciar]').addEventListener('click', () => control.reiniciar());
$('[data-hoy]').addEventListener('click', () => (control.hoy ? salirDeHoy() : irAHoy()));
document.addEventListener('keydown', (e) => {
  // Keys used inside the Balance window belong to it.
  if (e.target.closest?.('dialog')) return;
  // Typing or choosing in a list must not move the clock.
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.code === 'Space') {
    e.preventDefault();
    control.reproduciendo ? control.pausar() : control.reproducir();
  } else if (e.code === 'ArrowRight') control.siguienteEvento();
});

function bienvenida() {
  panel.mensaje({ de: 'ia', titulo: 'Semana del 28 de agosto de 2025' }).texto(
    `Soy Silo. Esta es una semana real: el temporal del 30 y 31 de agosto de 2025 alrededor de Arteaga, con la lluvia y los pronósticos de esos días.\n\nHay ${t(control.contadores.total)} en ${mundo.lotes.length} lotes y ${mundo.flota.length} camiones. Los colores del mapa salen de reglas fijas; yo leo ese estado, aviso y opero el plan.\n\nTocá "Siguiente evento" o la flecha derecha para recorrer la semana. En cualquier momento podés tocar un camino del mapa: te muestro cuántos milímetros de agua retiene y por qué está de ese color. También podés tocar un lote, saltar a otra hora en la franja de abajo, o pedirme algo acá.`,
  );
}

chats.limpiar();
await asistente.iniciar();
bienvenida();
pintarHora(0);
pintarReloj();
franja.dibujar();
control.iniciar();
$('#carga').classList.add('listo');

// Handy for tests and for the pitch rehearsal.
window.hayPiso = { control, asistente, ui, mundo, desplegables };
