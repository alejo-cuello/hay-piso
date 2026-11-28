// Collapsible blocks: every part of the screen except the map folds away and unfolds again, so the
// map can take the room. Only the drawing changes: the engine, the clock, the phones and the AI keep
// working while a block is folded, and never know it is.
//
// - The left column (phones) starts open. Everything else starts closed.
// - The phones column folds into a narrow strip that counts what arrived meanwhile.
// - The AI is a floating window that starts closed, behind a floating button that calls for attention
//   and counts the unread messages.
// - When the AI waits for an answer that lives in a closed block (approve the plan, the truck driver's
//   buttons), that block opens by itself.
// - The phones, the week strip, the AI window and the road card start every load in their default
//   state. For the other small blocks, what the viewer opens with a click is remembered in this browser.

const GUARDADO = 'hay-piso.abiertos';
const FLECHA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z"/></svg>';
const CRUZ = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z"/></svg>';
const CHISPA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8zM19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9zM5 15l.7 1.8 1.8.7-1.8.7L5 20l-.7-1.8-1.8-.7 1.8-.7z"/></svg>';
const $ = (s, raiz = document) => raiz.querySelector(s);

function leerGuardado() {
  try {
    const v = JSON.parse(localStorage.getItem(GUARDADO) ?? '[]');
    return new Set(Array.isArray(v) ? v : []);
  } catch {
    return new Set(); // private window or blocked storage: everything starts closed
  }
}

export class Desplegables {
  constructor({ control, chats }) {
    this.bloques = new Map();
    const camionero = $('[data-chat="camionero"]');
    const productor = $('[data-chat="productor"]');
    const mensajesIA = $('[data-mensajes]');
    const mensajesChats = () => Object.values(chats.telefonos)
      .reduce((s, t) => s + [...t.contactos.values()].reduce((a, c) => a + c.mensajes.length, 0), 0);

    // clave: the element's data-plegable, the body class plegado-<clave> and the saved name.
    // sentido: where the block folds to (the arrow points there). lugar(el): where the button goes.
    // riel: a folded side column becomes a strip with this title. contar(): what the strip counts.
    // pide(): the block holds an answer the AI is waiting for. padre: block that has to unfold with it.
    // redibuja: the block rewrites its contents, so the button is put back each time.
    const definiciones = [
      {
        clave: 'chats', nombre: 'los teléfonos', sentido: 'izquierda', recordar: false, abierto: true, lugar: (el) => ({ padre: $('.chats-titulo', el) }),
        riel: 'WhatsApp simulado · la IA escribe sola', contar: mensajesChats, observar: [camionero, productor],
      },
      { clave: 'camioneros', nombre: 'el teléfono de los camioneros', sentido: 'arriba', recordar: false, abierto: true, padre: 'chats', pide: () => !!$('.wa-respuestas', camionero), observar: [camionero] },
      { clave: 'productores', nombre: 'el teléfono de los productores', sentido: 'arriba', recordar: false, abierto: true, padre: 'chats', pide: () => !!$('.wa-respuestas', productor), observar: [productor] },
      { clave: 'franja', nombre: 'la franja de la semana', sentido: 'abajo', recordar: false, lugar: (el) => ({ padre: $('.franja-lado', el), antes: $('.franja-dias', el) }), etiqueta: 'Hoy y los días siguientes: lluvia y color de los caminos' },
      {
        clave: 'ia', nombre: 'el chat de Silo', lugar: (el) => ({ padre: $('header', el) }),
        flotante: 'Gestión', recordar: false, contar: () => mensajesIA.querySelectorAll('.msg-ia').length, pide: () => !!$('.botones', mensajesIA), observar: [mensajesIA],
      },
      { clave: 'momento', nombre: 'el cartel del momento', sentido: 'derecha', chico: true, redibuja: true },
      { clave: 'rutas', nombre: 'la referencia de las rutas', sentido: 'derecha', chico: true, etiqueta: 'Rutas' },
      {
        clave: 'ficha', nombre: 'la ficha', sentido: 'abajo', chico: true, redibuja: true, recordar: false,
        lugar: (el) => {
          const h3 = $('h3', el);
          return h3 ? { padre: h3, antes: $('[data-cerrar]', h3) } : {};
        },
      },
      { clave: 'invitacion', nombre: 'la invitación', sentido: 'abajo', chico: true },
      { clave: 'creditos', nombre: 'los créditos', sentido: 'izquierda', chico: true, etiqueta: 'Fuentes' },
    ];
    const abiertos = leerGuardado();
    for (const d of definiciones) this.#registrar({ ...d, el: $(`[data-plegable="${d.clave}"]`) }, abiertos);

    // Every new card (a road or a lot) starts closed too: its title shows what was selected.
    control.on('seleccion', (sel) => {
      if (sel) this.fijar('ficha', true);
    });

    // Escape closes the floating AI window.
    document.addEventListener('keydown', (e) => {
      // With a modal window open, Escape is for that window only.
      if (e.key === 'Escape' && !document.querySelector('dialog[open]') && !this.plegado('ia')) this.fijar('ia', true);
    });
  }

  plegado(clave) {
    return !!this.bloques.get(clave)?.plegado;
  }

  // guardar: true only for the viewer's own clicks. What opens by itself is not remembered.
  fijar(clave, plegado, { guardar = false } = {}) {
    const b = this.bloques.get(clave);
    if (!b) return;
    b.plegado = plegado;
    b.el.classList.toggle('plegado', plegado);
    document.body.classList.toggle(`plegado-${clave}`, plegado);
    const verbos = b.flotante ? ['Abrir', 'Cerrar'] : ['Desplegar', 'Plegar'];
    const texto = `${verbos[plegado ? 0 : 1]} ${b.nombre}`;
    b.boton.setAttribute('aria-expanded', String(!plegado));
    b.boton.setAttribute('aria-label', texto);
    b.boton.title = texto;
    if (b.contar) {
      b.base = b.contar();
      this.#contar(b);
    }
    // Messages written while the window was closed could not scroll it: show the latest one.
    if (b.flotante && !plegado) {
      const lista = $('[data-mensajes]', b.el);
      lista.scrollTop = lista.scrollHeight;
    }
    if (guardar && b.recordar) this.#guardar(b);
  }

  #registrar(d, abiertos) {
    const { el } = d;
    if (!el) return;
    const b = { recordar: true, sentido: 'abajo', ...d, plegado: false, base: 0, pedia: false };

    b.boton = document.createElement('button');
    b.boton.type = 'button';
    b.boton.className = d.chico ? 'plegar chico' : 'plegar';
    b.boton.dataset.sentido = b.sentido;
    b.boton.innerHTML = d.flotante ? CRUZ : FLECHA;
    b.boton.addEventListener('click', (e) => {
      e.stopPropagation();
      this.fijar(b.clave, !b.plegado, { guardar: true });
    });

    if (d.etiqueta) {
      const s = document.createElement('span');
      s.className = 'plegado-etiqueta';
      s.textContent = d.etiqueta;
      el.appendChild(s);
    }

    const poner = () => {
      if (el.contains(b.boton)) return;
      const { padre = el, antes = null } = d.lugar?.(el) ?? {};
      padre.insertBefore(b.boton, antes);
    };
    poner();
    if (d.redibuja) new MutationObserver(poner).observe(el, { childList: true });

    if (d.riel) {
      b.riel = document.createElement('button');
      b.riel.type = 'button';
      b.riel.className = 'riel';
      b.riel.dataset.sentido = b.sentido;
      b.riel.innerHTML = `${FLECHA}<span class="riel-titulo"></span><span class="riel-aviso" hidden></span>`;
      b.riel.querySelector('.riel-titulo').textContent = d.riel;
      b.riel.setAttribute('aria-label', `Desplegar ${b.nombre}`);
      b.riel.title = `Desplegar ${b.nombre}`;
      b.riel.addEventListener('click', () => this.fijar(b.clave, false, { guardar: true }));
      b.aviso = b.riel.querySelector('.riel-aviso');
      el.appendChild(b.riel);
    }

    // The floating button lives outside the block, which is hidden while closed.
    if (d.flotante) {
      b.riel = document.createElement('button');
      b.riel.type = 'button';
      b.riel.className = 'flotante-ia';
      b.riel.innerHTML = `<span class="flotante-icono">${CHISPA}</span><b class="flotante-texto"></b><span class="riel-aviso" hidden></span>`;
      b.riel.querySelector('b').textContent = d.flotante;
      b.riel.addEventListener('click', () => this.fijar(b.clave, false));
      b.aviso = b.riel.querySelector('.riel-aviso');
      document.body.appendChild(b.riel);
    }

    if (d.observar) {
      const mo = new MutationObserver(() => this.#revisar(b));
      for (const n of d.observar) if (n) mo.observe(n, { childList: true, subtree: true });
    }

    this.bloques.set(b.clave, b);
    this.fijar(b.clave, !(b.abierto || (b.recordar && abiertos.has(b.clave))));
  }

  // The strip of a folded column counts the messages that arrived since it was folded.
  #contar(b) {
    if (!b.contar || !b.aviso) return;
    const total = b.contar();
    if (!b.plegado || total < b.base) b.base = total;
    const n = total - b.base;
    b.aviso.hidden = !n;
    b.aviso.textContent = n;
    // The floating button's name starts with the word it shows, then says what it opens.
    const abrir = b.flotante ? `${b.flotante}: abrir ${b.nombre}` : `Desplegar ${b.nombre}`;
    b.riel.title = n ? `${abrir} · ${n} ${n === 1 ? 'mensaje nuevo' : 'mensajes nuevos'}` : abrir;
    b.riel.setAttribute('aria-label', b.riel.title);
    b.riel.classList.toggle('con-aviso', n > 0);
  }

  // Something changed inside a block: update the counter, and unfold it if the AI waits for an answer there.
  #revisar(b) {
    this.#contar(b);
    if (b.pide) {
      const pide = b.pide();
      if (pide && !b.pedia) {
        if (b.padre) this.fijar(b.padre, false);
        this.fijar(b.clave, false);
      }
      b.pedia = pide;
    }
  }

  #guardar(b) {
    try {
      const abiertos = leerGuardado();
      if (b.plegado) abiertos.delete(b.clave);
      else abiertos.add(b.clave);
      localStorage.setItem(GUARDADO, JSON.stringify([...abiertos]));
    } catch {
      // Storage blocked: the choice simply is not remembered.
    }
  }
}
