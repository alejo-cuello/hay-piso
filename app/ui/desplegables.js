// Collapsible blocks: every part of the screen except the map folds away and unfolds again, so the
// map can take the room. Only the drawing changes: the engine, the clock, the phones and the AI keep
// working while a block is folded, and never know it is.
//
// - The two side columns (phones and AI) fold into a narrow strip that counts what arrived meanwhile.
// - When the AI waits for an answer that lives in a folded block (approve the plan, the truck driver's
//   buttons), that block unfolds by itself.
// - Each viewer's choice is remembered in this browser. The road card always opens unfolded.

const GUARDADO = 'hay-piso.plegados';
const FLECHA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z"/></svg>';
const $ = (s, raiz = document) => raiz.querySelector(s);

function leerGuardado() {
  try {
    const v = JSON.parse(localStorage.getItem(GUARDADO) ?? '[]');
    return new Set(Array.isArray(v) ? v : []);
  } catch {
    return new Set(); // private window or blocked storage: everything starts unfolded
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
      { clave: 'barra', nombre: 'la barra de arriba', sentido: 'arriba' },
      {
        clave: 'chats', nombre: 'los teléfonos', sentido: 'izquierda', lugar: (el) => ({ padre: $('.chats-titulo', el) }),
        riel: 'WhatsApp simulado · la IA escribe sola', contar: mensajesChats, observar: [camionero, productor],
      },
      { clave: 'camioneros', nombre: 'el teléfono de los camioneros', sentido: 'arriba', padre: 'chats', pide: () => !!$('.wa-respuestas', camionero), observar: [camionero] },
      { clave: 'productores', nombre: 'el teléfono de los productores', sentido: 'arriba', padre: 'chats', pide: () => !!$('.wa-respuestas', productor), observar: [productor] },
      { clave: 'franja', nombre: 'la franja de la semana', sentido: 'abajo', lugar: (el) => ({ antes: el.firstChild }), etiqueta: 'Semana: lluvia por hora y color de los caminos' },
      {
        clave: 'ia', nombre: 'el panel de la IA', sentido: 'derecha', lugar: (el) => ({ padre: $('header', el) }),
        riel: 'IA del acopio', contar: () => mensajesIA.querySelectorAll('.msg-ia').length, pide: () => !!$('.botones', mensajesIA), observar: [mensajesIA],
      },
      { clave: 'leyenda', nombre: 'la leyenda', sentido: 'izquierda', chico: true },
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
    const guardado = leerGuardado();
    for (const d of definiciones) this.#registrar({ ...d, el: $(`[data-plegable="${d.clave}"]`) }, guardado);

    // A new road or lot on the card, picked by the visitor or shown by the AI, has to be seen.
    control.on('seleccion', (sel) => {
      if (sel) this.fijar('ficha', false);
    });
  }

  plegado(clave) {
    return !!this.bloques.get(clave)?.plegado;
  }

  fijar(clave, plegado, { guardar = true } = {}) {
    const b = this.bloques.get(clave);
    if (!b) return;
    b.plegado = plegado;
    b.el.classList.toggle('plegado', plegado);
    document.body.classList.toggle(`plegado-${clave}`, plegado);
    const texto = `${plegado ? 'Desplegar' : 'Plegar'} ${b.nombre}`;
    b.boton.setAttribute('aria-expanded', String(!plegado));
    b.boton.setAttribute('aria-label', texto);
    b.boton.title = texto;
    if (b.contar) {
      b.base = b.contar();
      this.#contar(b);
    }
    if (guardar && b.recordar) this.#guardar();
  }

  #registrar(d, guardado) {
    const { el } = d;
    if (!el) return;
    const b = { recordar: true, sentido: 'abajo', ...d, plegado: false, base: 0, pedia: false };

    b.boton = document.createElement('button');
    b.boton.type = 'button';
    b.boton.className = d.chico ? 'plegar chico' : 'plegar';
    b.boton.dataset.sentido = b.sentido;
    b.boton.innerHTML = FLECHA;
    b.boton.addEventListener('click', (e) => {
      e.stopPropagation();
      this.fijar(b.clave, !b.plegado);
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
      b.riel.addEventListener('click', () => this.fijar(b.clave, false));
      b.aviso = b.riel.querySelector('.riel-aviso');
      el.appendChild(b.riel);
    }

    if (d.observar) {
      const mo = new MutationObserver(() => this.#revisar(b));
      for (const n of d.observar) if (n) mo.observe(n, { childList: true, subtree: true });
    }

    this.bloques.set(b.clave, b);
    this.fijar(b.clave, b.recordar && guardado.has(b.clave), { guardar: false });
  }

  // The strip of a folded column counts the messages that arrived since it was folded.
  #contar(b) {
    if (!b.contar || !b.aviso) return;
    const total = b.contar();
    if (!b.plegado || total < b.base) b.base = total;
    const n = total - b.base;
    b.aviso.hidden = !n;
    b.aviso.textContent = n;
    b.riel.title = n ? `Desplegar ${b.nombre} · ${n} ${n === 1 ? 'mensaje nuevo' : 'mensajes nuevos'}` : `Desplegar ${b.nombre}`;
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

  #guardar() {
    try {
      const lista = [...this.bloques.values()].filter((b) => b.recordar && b.plegado).map((b) => b.clave);
      localStorage.setItem(GUARDADO, JSON.stringify(lista));
    } catch {
      // Storage blocked: the choice simply is not remembered.
    }
  }
}
