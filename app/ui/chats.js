// Two simulated WhatsApp phones: truck drivers and producers. Each contact has its own conversation.
// Nothing is really sent. The only message with a real effect is the truck driver's answer.
//
// Messages are not dropped in all at once: each phone has a queue, shows who the AI is writing to,
// and delivers one message at a time, so the visitor sees the AI doing the work.

const escapar = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const parrafos = (s) => escapar(s).replace(/\n/g, '<br>');
const COLORES = ['#00a884', '#53bdeb', '#ff8a8c', '#a695e7', '#f6c443', '#7ae3c3', '#ffa97a', '#d88deb', '#6bcbef', '#9bd66a', '#e2a85f', '#f08bb4', '#8fb3ff', '#c5d86d'];
const DOBLE_TILDE = '<svg class="tildes" viewBox="0 0 16 11" aria-hidden="true"><path d="M11.07.65 5.9 6.9 4.2 5.1l-.7.7 2.45 2.6L11.8 1.3zM14.6.65 9.43 6.9l-.6-.63-.66.8 1.3 1.37L15.3 1.3zM.5 5.8l2.45 2.6.66-.8L1.2 5.1z"/></svg>';
const PUNTOS = '<span class="wa-puntos"><i></i><i></i><i></i></span>';
const ICONO = {
  atras: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4l1.4 1.4L7.8 11H20v2H7.8l5.6 5.6L12 20l-8-8z"/></svg>',
  mas: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7a2 2 0 100-4 2 2 0 000 4zm0 7a2 2 0 100-4 2 2 0 000 4zm0 7a2 2 0 100-4 2 2 0 000 4z"/></svg>',
  mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14a3 3 0 003-3V5a3 3 0 00-6 0v6a3 3 0 003 3zm5.3-3a5.3 5.3 0 01-10.6 0H5a7 7 0 006 6.9V21h2v-3.1a7 7 0 006-6.9z"/></svg>',
  cara: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 18a8 8 0 110-16 8 8 0 010 16zm-3.5-9a1.5 1.5 0 100-3 1.5 1.5 0 000 3zm7 0a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM12 17.5a5.5 5.5 0 005-3.5H7a5.5 5.5 0 005 3.5z"/></svg>',
  ia: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8zM19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9zM5 15l.7 1.8 1.8.7-1.8.7L5 20l-.7-1.8-1.8-.7 1.8-.7z"/></svg>',
};

// Milliseconds the AI "writes" before each message lands.
const DEMORA = { lote: 320, atraso: 110, uno: 950, respuesta: 1300 };

class Telefono {
  // contactos: [{ id, nombre, detalle }]
  constructor(raiz, { titulo, contactos, hora }) {
    this.raiz = raiz;
    this.titulo = titulo;
    this.hora = hora;
    this.contactos = new Map(contactos.map((c, i) => [c.id, { ...c, color: COLORES[i % COLORES.length], mensajes: [], sinLeer: 0, orden: 0, reciente: 0 }]));
    this.abierto = null;
    this.reloj = 0;
    this.respuesta = null; // { contacto, titulo, opciones, alElegir }
    this.cola = [];
    this.escribiendo = null; // { id, de } while a message is being written
    this.lote = null; // { total, hechos } of the batch being sent
    this.resumen = null; // "12 mensajes enviados" for a moment after a batch
    this.alTerminar = [];
    raiz.addEventListener('click', (e) => {
      const fila = e.target.closest('[data-contacto]');
      if (fila) return this.abrir(fila.dataset.contacto);
      if (e.target.closest('[data-atras]')) return this.cerrar();
      const op = e.target.closest('[data-opcion]');
      if (op && this.respuesta) this.respuesta.alElegir(this.respuesta.opciones[Number(op.dataset.opcion)].valor);
    });
    this.dibujar();
  }

  limpiar() {
    clearTimeout(this.temporizador);
    clearTimeout(this.temporizadorResumen);
    for (const c of this.contactos.values()) Object.assign(c, { mensajes: [], sinLeer: 0, orden: 0, reciente: 0 });
    Object.assign(this, { abierto: null, respuesta: null, cola: [], escribiendo: null, lote: null, resumen: null, alTerminar: [] });
    this.dibujar();
  }

  avatar(c) {
    const iniciales = c.nombre.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
    return `<span class="wa-avatar" style="background:${c.color}">${escapar(iniciales)}</span>`;
  }

  // ---- Queue
  encolar(item) {
    this.cola.push(item);
    if (this.lote) this.lote.total += 1;
    else {
      clearTimeout(this.temporizadorResumen);
      this.resumen = null;
      this.lote = { total: 1, hechos: 0, salientes: 0 };
    }
    if (!this.escribiendo) this.#siguiente();
    else this.dibujar();
  }

  #siguiente() {
    const it = this.cola.shift();
    if (!it) {
      const lote = this.lote;
      this.escribiendo = null;
      this.lote = null;
      if (lote && lote.salientes >= 2) {
        this.resumen = `${lote.salientes} mensajes enviados por la IA`;
        this.temporizadorResumen = setTimeout(() => {
          this.resumen = null;
          this.dibujar();
        }, 4200);
      }
      const pendientes = this.alTerminar.splice(0);
      this.dibujar();
      for (const fn of pendientes) fn();
      // One more draw once the "just arrived" tint has faded, so the list goes back to rest.
      clearTimeout(this.temporizadorReposo);
      this.temporizadorReposo = setTimeout(() => !this.escribiendo && this.dibujar(), 1700);
      return;
    }
    if (it.abrir) {
      this.abierto = it.id;
      this.contactos.get(it.id).sinLeer = 0;
    }
    this.escribiendo = { id: it.id, de: it.de };
    this.dibujar();
    // A long backlog (two events close together) is delivered faster, so the phone never falls behind the map.
    const demora = it.de === 'ellos' ? DEMORA.respuesta : this.cola.length > 10 ? DEMORA.atraso : this.lote.total >= 3 ? DEMORA.lote : DEMORA.uno;
    this.temporizador = setTimeout(() => {
      this.#entregar(it);
      this.#siguiente();
    }, demora);
  }

  #entregar({ id, de, texto, sello }) {
    const c = this.contactos.get(id);
    c.mensajes.push({ de, texto, dia: sello.dia, hora: sello.hora, diaLargo: sello.diaLargo });
    c.orden = ++this.reloj;
    c.reciente = Date.now();
    if (de === 'ellos' && this.abierto !== id) c.sinLeer += 1;
    this.lote.hechos += 1;
    if (de === 'ia') this.lote.salientes += 1;
    this.raiz.classList.add('nuevo');
    clearTimeout(this.destello);
    this.destello = setTimeout(() => this.raiz.classList.remove('nuevo'), 900);
  }

  cuandoTermine(fn) {
    if (!this.escribiendo && !this.cola.length) fn();
    else this.alTerminar.push(fn);
  }

  abrir(id) {
    if (!this.contactos.has(id)) return;
    this.abierto = id;
    this.contactos.get(id).sinLeer = 0;
    this.dibujar();
  }

  cerrar() {
    this.abierto = null;
    this.dibujar();
  }

  // ---- Drawing
  dibujar() {
    if (this.abierto) this.#conversacion(this.contactos.get(this.abierto));
    else this.#lista();
  }

  // Strip under the header: what the AI is doing on this phone right now.
  #actividad() {
    if (this.lote && this.escribiendo?.de === 'ia') {
      const c = this.contactos.get(this.escribiendo.id);
      const varios = this.lote.total >= 2;
      const pct = Math.round((this.lote.hechos / this.lote.total) * 100);
      return `<div class="wa-actividad">${ICONO.ia}<span>La IA le escribe a <b>${escapar(c.nombre)}</b>${varios ? ` · ${this.lote.hechos + 1} de ${this.lote.total}` : ''}</span>${varios ? `<i style="width:${pct}%"></i>` : ''}</div>`;
    }
    if (this.resumen) return `<div class="wa-actividad hecho">${ICONO.ia}<span>${escapar(this.resumen)}</span></div>`;
    return '';
  }

  #lista() {
    const ahora = Date.now();
    const filas = [...this.contactos.values()].sort((a, b) => b.orden - a.orden);
    // The contact being written to goes first, so the visitor sees where the next message lands.
    const e = this.escribiendo;
    if (e) filas.sort((a, b) => (b.id === e.id) - (a.id === e.id));
    const sinLeer = filas.reduce((s, c) => s + (c.sinLeer ? 1 : 0), 0);
    this.raiz.innerHTML = `
      <header class="wa-barra">
        <b>${escapar(this.titulo)}</b>
        <small>${filas.length} contactos · simulado${sinLeer ? ` · ${sinLeer} sin leer` : ''}</small>
        <span class="wa-iconos">${ICONO.mas}</span>
      </header>
      ${this.#actividad()}
      <div class="wa-lista">
        ${filas.map((c) => {
          const u = c.mensajes.at(-1);
          const escribe = e?.id === c.id;
          const previa = escribe
            ? `<em class="wa-escribe">${e.de === 'ia' ? 'la IA está escribiendo' : 'escribiendo'}${PUNTOS}</em>`
            : u ? `${u.de === 'ia' ? DOBLE_TILDE : ''}${escapar(u.texto.replace(/\s+/g, ' '))}` : `<i>${escapar(c.detalle)}</i>`;
          return `<button type="button" class="wa-fila${c.sinLeer ? ' sin-leer' : ''}${ahora - c.reciente < 1500 ? ' recien' : ''}${escribe ? ' escribe' : ''}" data-contacto="${escapar(c.id)}">
            ${this.avatar(c)}
            <span class="wa-fila-texto">
              <span class="wa-fila-arriba"><b>${escapar(c.nombre)}</b><time>${u ? escapar(`${u.dia} ${u.hora}`) : ''}</time></span>
              <span class="wa-fila-abajo"><span class="wa-previa">${previa}</span>${c.sinLeer ? `<span class="wa-globo">${c.sinLeer}</span>` : ''}</span>
            </span>
          </button>`;
        }).join('')}
      </div>`;
  }

  #conversacion(c) {
    let dia = null;
    const ahora = Date.now();
    const burbujas = c.mensajes.map((m, i) => {
      const separador = m.dia !== dia ? `<div class="wa-dia"><span>${escapar(m.diaLargo ?? m.dia)}</span></div>` : '';
      dia = m.dia;
      const nueva = i === c.mensajes.length - 1 && ahora - c.reciente < 1500 ? ' nueva' : '';
      return `${separador}<div class="wa-burbuja ${m.de === 'ia' ? 'saliente' : 'entrante'}${nueva}"><p>${parrafos(m.texto)}</p><span class="wa-meta">${escapar(m.hora)}${m.de === 'ia' ? DOBLE_TILDE : ''}</span></div>`;
    }).join('');
    const e = this.escribiendo?.id === c.id ? this.escribiendo : null;
    const tecleo = e ? `<div class="wa-burbuja wa-tecleo ${e.de === 'ia' ? 'saliente' : 'entrante'}">${e.de === 'ia' ? '<small>La IA escribe</small>' : ''}${PUNTOS}</div>` : '';
    const r = this.respuesta && this.respuesta.contacto === c.id && !e && !this.cola.length ? this.respuesta : null;
    const otros = [...this.contactos.values()].filter((x) => x.sinLeer).length;
    this.raiz.innerHTML = `
      <header class="wa-barra wa-barra-chat">
        <button type="button" class="wa-atras" data-atras aria-label="Volver a la lista">${ICONO.atras}${otros ? `<span class="wa-globo">${otros}</span>` : ''}</button>
        ${this.avatar(c)}
        <span class="wa-titulo"><b>${escapar(c.nombre)}</b><small${e?.de === 'ellos' ? ' class="wa-escribe"' : ''}>${e?.de === 'ellos' ? 'escribiendo…' : escapar(c.detalle)}</small></span>
        <span class="wa-iconos">${ICONO.mas}</span>
      </header>
      ${this.#actividad()}
      <div class="wa-mensajes">${burbujas || (tecleo ? '' : '<div class="wa-dia"><span>Sin mensajes todavía</span></div>')}${tecleo}</div>
      ${r ? `<div class="wa-respuestas"><small>${escapar(r.titulo)}</small>${r.opciones.map((o, i) => `<button type="button" data-opcion="${i}">${escapar(o.etiqueta)}</button>`).join('')}</div>` : ''}
      <footer class="wa-entrada"><span class="wa-campo">${ICONO.cara}<i>Mensaje</i></span><span class="wa-mic">${ICONO.mic}</span></footer>`;
    const caja = this.raiz.querySelector('.wa-mensajes');
    caja.scrollTop = caja.scrollHeight;
  }
}

export class Chats {
  // hora(): { dia: 'sáb 30', diaLargo: 'Sábado 30 de agosto', hora: '11:00' } of the simulated clock.
  constructor({ camionero, productor }, { camioneros, productores, hora }) {
    this.telefonos = {
      camionero: new Telefono(camionero, { titulo: 'Camioneros', contactos: camioneros, hora }),
      productor: new Telefono(productor, { titulo: 'Productores', contactos: productores, hora }),
    };
  }

  limpiar() {
    for (const t of Object.values(this.telefonos)) t.limpiar();
  }

  // de: 'ia' (the depot writes) or 'ellos' (the contact answers).
  // a: a contact id, a list of ids, or 'todos'. texto: a string, or a function of the contact for a personal message.
  // abrir: opens that conversation on the phone (used when one contact matters; a broadcast keeps the list).
  enviar(chat, { de = 'ia', a, texto, abrir = false }) {
    const t = this.telefonos[chat];
    const ids = (a === 'todos' ? [...t.contactos.keys()] : Array.isArray(a) ? a : [a]).filter((id) => t.contactos.has(id));
    const sello = t.hora(); // the simulated time of the event, not of the delivery
    const mensajes = ids.map((id) => ({ id, de, sello, texto: typeof texto === 'function' ? texto(t.contactos.get(id)) : texto })).filter((m) => m.texto);
    // Several recipients: the list view, where the visitor watches every chat receive its own message.
    if (mensajes.length > 1 && !t.respuesta) t.abierto = null;
    mensajes.forEach((m, i) => t.encolar({ ...m, abrir: abrir && mensajes.length === 1 && i === 0 }));
    return mensajes.length;
  }

  abrir(chat, id) {
    const t = this.telefonos[chat];
    t.cuandoTermine(() => t.abrir(id));
  }

  pedirRespuesta(chat, contacto, titulo, opciones, alElegir) {
    const t = this.telefonos[chat];
    t.respuesta = { contacto, titulo, opciones, alElegir };
    t.cuandoTermine(() => t.abrir(contacto));
  }

  quitarRespuesta(chat) {
    const t = this.telefonos[chat];
    t.respuesta = null;
    t.dibujar();
  }
}
