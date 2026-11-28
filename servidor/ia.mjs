// Language model proxy. The browser posts the question and the engine state; this module adds the
// instructions and the key, calls the model and streams back plain events:
//   data: {"t":"texto","d":"..."}   data: {"t":"accion","nombre":"...","args":{...}}   data: {"t":"fin"}
// The key is read from the environment (or .env) and never leaves the server.
//
// Provider: Google Gemini, Interactions API (https://generativelanguage.googleapis.com/v1beta/interactions).
import { HERRAMIENTAS } from '../app/ia/herramientas.js';

const URL_GEMINI = 'https://generativelanguage.googleapis.com/v1beta/interactions';
// Measured on 2026-11-26 (scripts/08-ia.mjs): gemini-3.6-flash starts answering in about 1.5 s with the right
// action; gemini-3.8-flash is as accurate but starts in 2.3 to 2.9 s; gemini-3.5-flash-lite is faster but
// writes the actions as text and gets figures wrong.
const MODELO_POR_DEFECTO = 'gemini-3.6-flash';
const ESPERA_SERVIDOR_MS = 20_000;

// Not every model accepts every thinking level (gemini-3.8-flash rejects "minimal"). The first level the
// model accepts is remembered; null means the model's own default.
const NIVELES = ['minimal', 'low', 'medium', null];
let nivelQueAnda;

const config = () => ({
  clave: process.env.GEMINI_API_KEY || process.env.IA_CLAVE || '',
  modelo: process.env.IA_MODELO || MODELO_POR_DEFECTO,
  pensamiento: nivelQueAnda !== undefined ? nivelQueAnda : process.env.IA_PENSAMIENTO || 'minimal',
});

// Called once when the server starts: finds the lowest thinking level the model accepts (so no question
// pays for a rejected attempt) and opens the connection to the provider.
export async function calentar() {
  const c = config();
  if (!c.clave) return null;
  for (const nivel of NIVELES.slice(Math.max(0, NIVELES.indexOf(c.pensamiento)))) {
    try {
      const r = await fetch(URL_GEMINI, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': c.clave },
        body: JSON.stringify({ model: c.modelo, store: false, input: 'Respondé solo: ok', generation_config: { ...(nivel ? { thinking_level: nivel } : {}), max_output_tokens: 200 } }),
        signal: AbortSignal.timeout(15_000),
      });
      if (r.ok) {
        nivelQueAnda = nivel;
        return nivel ?? 'el del modelo';
      }
      const detalle = await r.text();
      if (!/thinking level/i.test(detalle)) {
        console.error(`IA: el modelo respondió ${r.status} al arrancar: ${detalle.slice(0, 300)}`);
        return null;
      }
    } catch (e) {
      console.error(`IA: no se pudo contactar al modelo al arrancar (${e.message})`);
      return null;
    }
  }
  return null;
}

export function estadoIA() {
  const c = config();
  return { disponible: Boolean(c.clave), proveedor: c.clave ? 'gemini' : null, modelo: c.clave ? c.modelo : null };
}

const BASE = `Sos Silo, la inteligencia artificial del acopio de granos de Arteaga (Santa Fe) dentro de la app "¿Hay piso?". Hablás con la coordinadora de logística.

Cómo funciona: un motor de reglas fijas calcula el color de cada camino (verde se pasa, amarillo dudoso, rojo cortado), las rutas y el plan de despacho. Vos no calculás nada de eso: leés el estado que te pasan, lo explicás y operás con las acciones.

Reglas:
- Usá solo los números, nombres y fechas que vienen en los datos. No inventes ni estimes nada. Si un dato no está, decilo.
- No decidís el plan ni el color de un tramo. El orden de los lotes es el de "prioridades".
- Español rioplatense, de vos, tono de compañera de trabajo. Frases cortas. Sin markdown, sin listas con asteriscos, sin emojis.
- Toneladas con "t", kilómetros con "km", milímetros con "mm". Miles con punto y decimales con coma.`;

const PREGUNTA = `${BASE}

Respondé en 70 palabras o menos. Escribí siempre primero el texto de la respuesta (al menos una frase, también cuando el pedido es solo una orden) y, en la misma respuesta, llamá a la acción que corresponda. No esperes el resultado de la acción: la app lo agrega sola debajo de tu texto, así que no lo anticipes ni inventes cómo salió.

Guía de pedidos frecuentes:
- "¿Qué saco primero?": nombrá los tres primeros lotes de "prioridades" que tengan salida, cada uno con su motivo, y llamá a enfocar con tipo "lote" y el primero.
- "¿Puedo sacar N toneladas del lote de X el día D?": mirá "salida_por_dia" de ese lote en ese día (si el lote no figura ahí, ya no tiene grano en el campo: decilo con lo que muestra "lotes"). Si no dicen qué jueves, es el próximo que aparece ahí. Respondé sí o no, con la ventana horaria, los km de ruta y los viajes (N dividido 30, redondeado hacia arriba). Avisá si va por ruta alternativa o por tramos amarillos. Llamá a enfocar con ese lote. No muevas el lote salvo que te lo pidan.
- "¿Por qué no puedo pasar por ese camino?": si "seleccion_en_el_mapa" es un tramo, explicá ese; si no, "corte_mas_relevante". Usá su agua retenida, el umbral de corte, la lluvia, si cruza agua y la humedad. Llamá a explicar_tramo con ese identificador de tramo.
- "Avisá a los camioneros" o a los productores: llamá a avisar. Sin "mensaje", la app arma el plan del día de cada uno. Para una sola persona ("mandale un mensaje a Rubén", "escribile a Pérez"), usá a "camionero" o "productor" con su id (C1 a C12 o L01 a L14, están en "camiones" y "lotes") y decí en el texto a quién le escribís. Si te dictan qué decirle, ponelo en "mensaje".
- "Mandá el camión N por otro lado": llamá a otra_ruta con camion "CN".
- Mover un lote de día: mover_lote. Asignar un camión a un lote: reasignar_camion. Dudas sobre un tramo amarillo: preguntar_camionero.
- Si te piden algo que no se puede hacer con estas acciones, decilo en una frase.
- Si el pedido coincide con uno de la guía, llamá siempre a su acción: sin la llamada el mapa no se mueve y el mensaje no sale.`;

const MOMENTO = `${BASE}

Vas a redactar un aviso que le mandás a la coordinadora sin que te lo pida, en un momento de la semana. Te paso los hechos calculados por el motor y un texto de referencia con el contenido que tiene que quedar.

- Dos párrafos cortos como máximo, 90 palabras en total.
- Decí primero qué pasa y después qué hiciste o qué proponés.
- Conservá todos los números del texto de referencia que sean importantes para decidir.
- Si el texto de referencia termina con una pregunta, terminá con esa pregunta.
- No llames acciones: ya se ejecutaron.
- No agregues preguntas, ofrecimientos ni datos que no estén en el texto de referencia.`;

function armarPedido(cuerpo, c) {
  const comun = { model: c.modelo, stream: true, store: false, generation_config: { ...(c.pensamiento ? { thinking_level: c.pensamiento } : {}), max_output_tokens: 2000 } };
  if (cuerpo.tipo === 'momento') {
    return {
      ...comun,
      system_instruction: MOMENTO,
      input: `MOMENTO: ${cuerpo.titulo}\n\nHECHOS:\n${JSON.stringify(cuerpo.hechos)}\n\nTEXTO DE REFERENCIA:\n${cuerpo.respaldo}`,
    };
  }
  const historial = (cuerpo.historial ?? []).map((m) => `${m.rol === 'user' ? 'Coordinadora' : 'IA'}: ${m.texto}`).join('\n');
  return {
    ...comun,
    system_instruction: PREGUNTA,
    tools: HERRAMIENTAS.map((h) => ({ type: 'function', name: h.nombre, description: h.descripcion, parameters: h.parametros })),
    input: `ESTADO DEL MOTOR:\n${JSON.stringify(cuerpo.contexto)}\n\n${historial ? `CONVERSACIÓN RECIENTE:\n${historial}\n\n` : ''}PEDIDO DE LA COORDINADORA: ${String(cuerpo.pregunta ?? '').slice(0, 600)}`,
  };
}

const NOMBRES = new Set(HERRAMIENTAS.map((h) => h.nombre));

export async function responderIA(req, res, cuerpo) {
  const c = config();
  if (!c.clave) {
    res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ error: 'sin_modelo' }));
  }
  if (!['momento', 'pregunta'].includes(cuerpo?.tipo)) {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ error: 'pedido_invalido' }));
  }

  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), ESPERA_SERVIDOR_MS);
  res.on('close', () => corte.abort());
  const llamar = (nivel) => fetch(URL_GEMINI, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': c.clave },
    body: JSON.stringify(armarPedido(cuerpo, { ...c, pensamiento: nivel })),
    signal: corte.signal,
  });
  let r;
  try {
    let nivel = c.pensamiento;
    r = await llamar(nivel);
    // Thinking level not accepted by this model: try the next one and remember the one that works.
    while (r.status === 400 && NIVELES.indexOf(nivel) >= 0 && NIVELES.indexOf(nivel) < NIVELES.length - 1) {
      const detalle = await r.text();
      if (!/thinking level/i.test(detalle)) {
        console.error(`IA: el modelo respondió 400: ${detalle.slice(0, 400)}`);
        clearTimeout(reloj);
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ error: 'modelo_error', estado: 400 }));
      }
      nivel = NIVELES[NIVELES.indexOf(nivel) + 1];
      r = await llamar(nivel);
      if (r.ok) {
        nivelQueAnda = nivel;
        console.log(`IA: nivel de pensamiento para ${c.modelo}: ${nivel ?? 'el del modelo'}`);
      }
    }
  } catch (e) {
    clearTimeout(reloj);
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ error: 'modelo_sin_respuesta' }));
  }
  if (!r.ok || !r.body) {
    clearTimeout(reloj);
    const detalle = (await r.text().catch(() => '')).slice(0, 400);
    console.error(`IA: el modelo respondió ${r.status}: ${detalle}`);
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ error: 'modelo_error', estado: r.status }));
  }

  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  const enviar = (ev) => res.write(`data: ${JSON.stringify(ev)}\n\n`);
  const llamadas = new Map(); // step index -> { nombre, args (string being accumulated) }
  const cerrarLlamada = (indice) => {
    const ll = llamadas.get(indice);
    if (!ll) return;
    llamadas.delete(indice);
    if (!NOMBRES.has(ll.nombre)) return;
    let args = {};
    try {
      args = typeof ll.args === 'string' ? (ll.args.trim() ? JSON.parse(ll.args) : {}) : ll.args;
    } catch {
      return; // incomplete arguments: the action is skipped rather than run with a guess
    }
    if (args && typeof args === 'object' && !Array.isArray(args)) enviar({ t: 'accion', nombre: ll.nombre, args });
  };

  try {
    const dec = new TextDecoder();
    let resto = '';
    for await (const trozo of r.body) {
      resto += dec.decode(trozo, { stream: true });
      const lineas = resto.split(/\r?\n/);
      resto = lineas.pop();
      for (const linea of lineas) {
        if (!linea.startsWith('data:')) continue;
        const dato = linea.slice(5).trim();
        if (!dato || dato === '[DONE]') continue;
        let ev;
        try {
          ev = JSON.parse(dato);
        } catch {
          continue;
        }
        const tipo = ev.event_type;
        if (tipo === 'step.start' && ev.step?.type === 'function_call') {
          const previos = ev.step.arguments && Object.keys(ev.step.arguments).length ? JSON.stringify(ev.step.arguments) : '';
          llamadas.set(ev.index, { nombre: ev.step.name, args: previos });
        } else if (tipo === 'step.delta') {
          const d = ev.delta ?? {};
          if (d.type === 'text' && d.text) enviar({ t: 'texto', d: d.text });
          else if (d.type === 'arguments_delta' && llamadas.has(ev.index)) {
            const ll = llamadas.get(ev.index);
            ll.args = typeof d.arguments === 'string' ? ll.args + d.arguments : JSON.stringify(d.arguments ?? {});
          }
        } else if (tipo === 'step.stop') cerrarLlamada(ev.index);
        else if (tipo === 'error') {
          console.error('IA: error del modelo en el flujo:', JSON.stringify(ev).slice(0, 400));
          enviar({ t: 'error', m: 'modelo_error' });
        }
      }
    }
    for (const indice of [...llamadas.keys()]) cerrarLlamada(indice);
    enviar({ t: 'fin' });
  } catch (e) {
    enviar({ t: 'error', m: 'modelo_interrumpido' });
  } finally {
    clearTimeout(reloj);
    res.end();
  }
}
