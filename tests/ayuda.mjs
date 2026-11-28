// Test helpers: a controller built from the files on disk and a user interface that only records calls.
import { readFileSync } from 'node:fs';
import { Control } from '../app/control.js';

const leer = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
let datos = null;

export function crearControl() {
  datos ??= {
    tramosGeojson: leer('tramos.geojson'), clima: leer('clima.json'), pronosticos: leer('pronosticos.json'), lotes: leer('lotes.json'),
    localidades: leer('localidades.json'),
  };
  const control = new Control();
  control.preparar(structuredClone(datos));
  return control;
}

export function uiFalsa() {
  const llamadas = [];
  const anotar = (nombre) => (...args) => llamadas.push({ nombre, args });
  const mapa = Object.fromEntries(
    ['enfocarZona', 'enfocarTramo', 'enfocarRuta', 'enfocarLote', 'enfocarViaje', 'enfocarRutasActivas', 'compararRutas', 'quitarRuta', 'quitarResaltado'].map((n) => [n, anotar(`mapa.${n}`)]),
  );
  const chats = {
    mensajes: [],
    enviar(chat, m) {
      // Personal messages are functions of the contact: the fake phone resolves them with a sample contact.
      const texto = typeof m.texto === 'function' ? m.texto({ id: chat === 'camionero' ? 'C1' : 'L01', nombre: chat === 'camionero' ? 'Rubén' : 'Pérez' }) : m.texto;
      this.mensajes.push({ chat, de: m.de ?? 'ia', a: m.a, texto });
      llamadas.push({ nombre: 'chats.enviar', args: [chat, m] });
    },
    abrir: anotar('chats.abrir'),
    pedirRespuesta: anotar('chats.pedirRespuesta'),
    quitarRespuesta: anotar('chats.quitarRespuesta'),
  };
  const panel = {
    textos: [],
    estadoModelo() {},
    mensaje() {
      const textos = this.textos;
      return { texto: (t) => textos.push(t), botones() {}, quitarBotones() {}, acciones() {} };
    },
  };
  return { llamadas, mapa, chats, panel, preguntarCamionero: anotar('preguntarCamionero') };
}

// Moves the clock hour by hour to `hasta`, firing the moments like the real clock does.
export function avanzarHasta(control, hasta, alMomento) {
  while (control.h < hasta) {
    control.h += 1;
    control.t = control.h;
    for (const m of control.momentos) {
      if (m.h !== control.h || control.disparados.has(m.id)) continue;
      control.disparados.add(m.id);
      alMomento?.(m);
    }
  }
}
