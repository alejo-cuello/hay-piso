// AI panel: messages, suggested questions and free text.

const escapar = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const parrafos = (s) => escapar(s).split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');

const NOMBRE_ACCION = {
  enfocar: 'Movió el mapa', explicar_tramo: 'Explicó un tramo', mover_lote: 'Movió un lote', reasignar_camion: 'Reasignó un camión',
  otra_ruta: 'Cambió una ruta', avisar: 'Mandó un aviso', preguntar_camionero: 'Preguntó al camionero',
};

export class Panel {
  constructor(raiz, { alPreguntar, sugeridas }) {
    this.lista = raiz.querySelector('[data-mensajes]');
    this.estado = raiz.querySelector('[data-modelo]');
    const form = raiz.querySelector('form');
    const entrada = form.querySelector('input');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = entrada.value.trim();
      if (!q) return;
      entrada.value = '';
      alPreguntar(q);
    });
    const cont = raiz.querySelector('[data-sugeridas]');
    for (const s of sugeridas) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = s;
      b.addEventListener('click', () => alPreguntar(s));
      cont.appendChild(b);
    }
  }

  estadoModelo(m) {
    this.estado.textContent = m.disponible ? `Modelo: ${m.modelo}` : 'Sin modelo: textos de respaldo';
    this.estado.classList.toggle('sin', !m.disponible);
  }

  limpiar() {
    this.lista.innerHTML = '';
  }

  // Returns a handle to fill the message as the text arrives.
  mensaje({ de, titulo, proactivo }) {
    const el = document.createElement('article');
    el.className = `msg msg-${de}${proactivo ? ' proactivo' : ''}`;
    el.innerHTML = `${titulo ? `<header>${escapar(titulo)}</header>` : ''}<ul class="pasos" hidden></ul><div class="cuerpo"><span class="puntos"><i></i><i></i><i></i></span></div><footer></footer>`;
    this.lista.appendChild(el);
    const cuerpo = el.querySelector('.cuerpo');
    const pie = el.querySelector('footer');
    const bajar = () => (this.lista.scrollTop = this.lista.scrollHeight);
    bajar();
    return {
      el,
      // What the system did, ticked one by one: the work behind the message is part of the demo.
      pasos: (lista, cadaMs = 520) => {
        if (!lista?.length) return;
        const ul = el.querySelector('.pasos');
        ul.hidden = false;
        lista.forEach((texto, i) => {
          const li = document.createElement('li');
          li.textContent = texto;
          li.className = 'espera';
          ul.appendChild(li);
          setTimeout(() => {
            li.className = 'haciendo';
            bajar();
          }, i * cadaMs);
          setTimeout(() => (li.className = 'hecho'), (i + 1) * cadaMs);
        });
      },
      texto: (t, { escribiendo = false, respaldo = false } = {}) => {
        cuerpo.innerHTML = parrafos(t) + (escribiendo ? '<span class="cursor"></span>' : '');
        el.classList.toggle('respaldo', respaldo);
        bajar();
      },
      botones: (opciones, alElegir) => {
        const caja = document.createElement('div');
        caja.className = 'botones';
        for (const o of opciones) {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = o.etiqueta;
          if (o.principal) b.className = 'principal';
          b.addEventListener('click', () => alElegir(o.valor));
          caja.appendChild(b);
        }
        el.appendChild(caja);
        bajar();
      },
      quitarBotones: () => el.querySelector('.botones')?.remove(),
      acciones: (hechas) => {
        const nombres = [...new Set(hechas.filter((a) => a.ok).map((a) => NOMBRE_ACCION[a.nombre] ?? a.nombre))];
        pie.innerHTML = nombres.map((n) => `<span>${escapar(n)}</span>`).join('');
        bajar();
      },
    };
  }
}
