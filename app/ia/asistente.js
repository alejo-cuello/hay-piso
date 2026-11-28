// Orchestrates the AI: proactive messages at each moment, answers to the coordinator, actions and fallback.
// The language model writes text and chooses actions; the engine supplies every number and executes.
import { GUION, respuestaCamionero } from './guion.js';
import { crearAcciones, nombreTramo } from './acciones.js';
import { responderSinModelo } from './respaldo.js';
import { contextoIA } from './contexto.js';
import { numero, estadoLotes } from '../motor/consultas.js';
import { AMARILLO } from '../motor/semaforo.js';
import { pasosDe, PASOS_RESPUESTA } from './pasos.js';

export const ESPERA_MS = 8000; // without an answer in this time, the fallback text is shown

export class Asistente {
  constructor(control, ui) {
    this.control = control;
    this.ui = ui;
    this.acciones = crearAcciones(control, ui);
    this.modelo = { disponible: false };
    this.historial = []; // last turns, for the model
    this.latencias = []; // { tipo, primero_ms, total_ms, respaldo }
    this.forzarRespaldo = false;
  }

  async iniciar() {
    try {
      const r = await fetch('api/estado');
      this.modelo = (await r.json()).ia;
    } catch {
      this.modelo = { disponible: false };
    }
    this.ui.panel.estadoModelo(this.modelo);
  }

  get usaModelo() {
    return this.modelo.disponible && !this.forzarRespaldo;
  }

  // ---- Proactive message of a moment
  async alMomento(m) {
    const { control, ui } = this;
    const g = GUION[m.id](control);
    const msg = ui.panel.mensaje({ de: 'ia', titulo: `${m.dia} · ${m.titulo}`, proactivo: true });
    msg.pasos(pasosDe(m.id, control, g.hechos));
    Promise.resolve(g.acciones?.(ui)).catch((e) => console.error(e));

    if (g.decision) {
      const d = g.decision;
      control.esperar(d.tipo, d.porDefecto, (valor) => {
        msg.quitarBotones();
        const r = d.alResolver(valor, ui);
        if (r?.texto) {
          const respuesta = ui.panel.mensaje({ de: 'ia' });
          respuesta.pasos(PASOS_RESPUESTA[d.tipo]?.(control, valor));
          respuesta.texto(r.texto);
        }
        this.recordar('assistant', r?.texto ?? '');
      });
      msg.botones(d.opciones, (valor) => control.resolver(valor));
    }

    const texto = await this.redactar({ tipo: 'momento', momento: m.id, titulo: m.titulo, hechos: g.hechos, respaldo: g.texto }, msg);
    this.recordar('assistant', texto);
    return texto;
  }

  // Text for a proactive message: the model words the facts, or the fallback text is used.
  async redactar(pedido, msg) {
    if (!this.usaModelo) {
      msg.texto(pedido.respaldo);
      return pedido.respaldo;
    }
    let texto = '';
    const ok = await this.pedir(pedido, {
      alTexto: (d) => {
        texto += d;
        msg.texto(texto, { escribiendo: true });
      },
    });
    if (!ok || !texto.trim()) {
      msg.texto(pedido.respaldo, { respaldo: true });
      return pedido.respaldo;
    }
    msg.texto(texto);
    return texto;
  }

  // ---- Question of the coordinator
  async preguntar(pregunta) {
    const { control, ui } = this;
    ui.panel.mensaje({ de: 'usuario' }).texto(pregunta);
    const msg = ui.panel.mensaje({ de: 'ia' });
    this.recordar('user', pregunta);

    let texto = '';
    const hechas = [];
    const resultados = [];
    const ejecutar = (nombre, args) => {
      const r = this.acciones.ejecutar(nombre, args);
      hechas.push({ nombre, args, ok: r.ok });
      if (r.texto) resultados.push(r.texto);
      return r;
    };

    let conModelo = false;
    if (this.usaModelo && !control.hoy) {
      conModelo = await this.pedir(
        { tipo: 'pregunta', pregunta, contexto: contextoIA(control), historial: this.historial.slice(-7, -1) },
        {
          alTexto: (d) => {
            texto += d;
            msg.texto(texto, { escribiendo: true });
          },
          alAccion: (nombre, args) => ejecutar(nombre, args),
        },
      );
    }

    // Safety net over the model. It sometimes answers with actions only (the engine supplies the sentence)
    // or with text only (the keyword matcher supplies the action the request clearly asks for).
    if (conModelo && (!texto.trim() || !hechas.length)) {
      const red = responderSinModelo(control, pregunta);
      if (!hechas.length) for (const a of red.acciones) ejecutar(a.nombre, a.args);
      // Only when the matcher recognised the request: its "I am without the model" line is not an answer.
      if (!texto.trim() && !red.sinCoincidencia) texto = red.texto ?? '';
    }

    if (!conModelo) {
      texto = '';
      const r = responderSinModelo(control, pregunta);
      const res = r.acciones.map((a) => ejecutar(a.nombre, a.args));
      if (r.explicar) {
        const e = res[0];
        texto = e.ok ? `${e.datos.color === 'rojo' ? 'No se pasa' : e.datos.color === 'amarillo' ? 'Está dudoso' : 'Se pasa'} por ${nombreTramo(control.mundo, e.k)}. ${e.datos.motivo}` : '';
      } else if (r.lote) {
        const l = estadoLotes(control.mundo, control.estado, control.h).find((x) => x.id === r.lote);
        texto = `Lote de ${l.productor}: ${numero(l.en_campo)} t en el campo${l.embolsado ? ` y ${numero(l.embolsado)} embolsadas` : ''}, ${numero(l.entregado)} entregadas. ${l.tiene_salida ? `Tiene salida por una ruta de ${numero(l.ruta_km, 1)} km${l.por_alternativa ? ' (alternativa)' : ''}${l.tramos_amarillos ? `, con ${l.tramos_amarillos} tramos dudosos` : ''}.` : `Sin salida; calculo que reabre el ${l.reapertura_prevista}.`}`;
      } else texto = r.texto ?? '';
    }

    const completo = [texto.trim(), ...resultados].filter(Boolean).join('\n\n');
    msg.texto(completo || 'Listo.', { respaldo: !conModelo && this.modelo.disponible });
    msg.acciones(hechas);
    this.recordar('assistant', completo);
    return { texto: completo, acciones: hechas, conModelo };
  }

  recordar(rol, texto) {
    if (!texto) return;
    this.historial.push({ rol, texto: texto.slice(0, 1200) });
    if (this.historial.length > 12) this.historial.shift();
  }

  // ---- Truck driver question (also reachable from the action list)
  preguntarCamionero(k, dudoso) {
    const { control, ui } = this;
    const { mundo, h } = control;
    if (mundo.color(mundo.real, k, h) !== AMARILLO) return;
    control.pausar();
    const camion = mundo.flota.find((f) => f.id === (dudoso?.camion ?? 'C1'));
    const e = mundo.explicar(k, h);
    control.seleccionar({ tipo: 'tramo', k });
    ui.mapa.enfocarTramo(k);
    ui.chats.enviar('camionero', {
      a: camion.id, abrir: true,
      texto: `${camion.chofer}, ¿se puede pasar por ${nombreTramo(mundo, k)}${dudoso ? ` camino al lote de ${mundo.lotes[dudoso.i].productor}` : ''}? Lo tengo en amarillo: retiene ${numero(e.agua_retenida_mm, 1)} mm y se corta con ${numero(e.umbral_corte_mm, 1)}.`,
    });
    const opciones = [{ valor: false, etiqueta: 'No se pasa' }, { valor: true, etiqueta: 'Sí, se pasa' }];
    ui.chats.pedirRespuesta('camionero', camion.id, `Respondé como ${camion.chofer}`, opciones, (valor) => control.resolver(valor));
    control.esperar('respuesta_camionero', false, (pasa) => {
      ui.chats.quitarRespuesta('camionero');
      const r = respuestaCamionero(control, ui, k, dudoso, pasa);
      const respuesta = ui.panel.mensaje({ de: 'ia' });
      respuesta.pasos(PASOS_RESPUESTA.respuesta_camionero(control, pasa));
      respuesta.texto(r.texto);
      this.recordar('assistant', r.texto);
    });
  }

  // ---- Model call (server-sent events from /api/ia). Resolves to false on error or timeout.
  async pedir(pedido, { alTexto, alAccion } = {}) {
    const inicio = performance.now();
    const medida = { tipo: pedido.tipo, primero_ms: null, total_ms: null, respaldo: false };
    const control = new AbortController();
    let llego = false;
    const reloj = setTimeout(() => !llego && control.abort(), ESPERA_MS);
    try {
      const r = await fetch('api/ia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pedido), signal: control.signal });
      if (!r.ok || !r.body) throw new Error(`IA ${r.status}`);
      const lector = r.body.getReader();
      const dec = new TextDecoder();
      let resto = '';
      let fin = false;
      while (!fin) {
        const { value, done } = await lector.read();
        if (done) break;
        resto += dec.decode(value, { stream: true });
        const lineas = resto.split('\n');
        resto = lineas.pop();
        for (const linea of lineas) {
          if (!linea.startsWith('data:')) continue;
          const ev = JSON.parse(linea.slice(5));
          if (ev.t === 'texto') {
            if (!llego) {
              llego = true;
              medida.primero_ms = Math.round(performance.now() - inicio);
            }
            alTexto?.(ev.d);
          } else if (ev.t === 'accion') {
            if (!llego) {
              llego = true;
              medida.primero_ms = Math.round(performance.now() - inicio);
            }
            alAccion?.(ev.nombre, ev.args);
          } else if (ev.t === 'error') throw new Error(ev.m);
          else if (ev.t === 'fin') fin = true;
        }
      }
      medida.total_ms = Math.round(performance.now() - inicio);
      this.latencias.push(medida);
      return llego;
    } catch (e) {
      medida.respaldo = true;
      medida.total_ms = Math.round(performance.now() - inicio);
      medida.error = String(e.message ?? e);
      this.latencias.push(medida);
      return false;
    } finally {
      clearTimeout(reloj);
    }
  }
}
