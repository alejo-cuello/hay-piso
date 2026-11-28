// Step 7. Measures the language model through the running server (node server.mjs):
// the five test phrases, the latency of 10 questions, the proactive texts and the key check.
// Usage: node scripts/08-ia.mjs [http://localhost:8787]
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { RAIZ } from './lib/io.mjs';
import { crearControl, uiFalsa, avanzarHasta } from '../tests/ayuda.mjs';
import { contextoIA } from '../app/ia/contexto.js';
import { crearAcciones } from '../app/ia/acciones.js';
import { GUION } from '../app/ia/guion.js';
import { SUGERIDAS, responderSinModelo } from '../app/ia/respaldo.js';
import { tramoCortadoRelevante } from '../app/motor/consultas.js';

const BASE = process.argv[2] ?? 'http://localhost:8787';
const linea = (ok, txt) => console.log(`[${ok ? 'OK' : 'FALLA'}] ${txt}`);
const media = (xs) => Math.round(xs.reduce((s, x) => s + x, 0) / xs.length);

const estado = await (await fetch(`${BASE}/api/estado`)).json();
console.log('modelo:', JSON.stringify(estado.ia));
if (!estado.ia.disponible) {
  console.log('No hay modelo configurado: cargar la clave en .env y reiniciar el servidor.');
  process.exit(1);
}

async function pedir(cuerpo) {
  const t0 = performance.now();
  const r = await fetch(`${BASE}/api/ia`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  const salida = { estado: r.status, texto: '', acciones: [], primero_ms: null, total_ms: null, error: null };
  if (!r.ok) {
    salida.error = await r.text();
    salida.total_ms = Math.round(performance.now() - t0);
    return salida;
  }
  const dec = new TextDecoder();
  let resto = '';
  for await (const trozo of r.body) {
    resto += dec.decode(trozo, { stream: true });
    const lineas = resto.split('\n');
    resto = lineas.pop();
    for (const l of lineas) {
      if (!l.startsWith('data:')) continue;
      const ev = JSON.parse(l.slice(5));
      if ((ev.t === 'texto' || ev.t === 'accion') && salida.primero_ms === null) salida.primero_ms = Math.round(performance.now() - t0);
      if (ev.t === 'texto') salida.texto += ev.d;
      else if (ev.t === 'accion') salida.acciones.push({ nombre: ev.nombre, args: ev.args });
      else if (ev.t === 'error') salida.error = ev.m;
    }
  }
  salida.total_ms = Math.round(performance.now() - t0);
  return salida;
}

// ---- The five phrases, at two moments of the week: 10 questions.
const ESPERADAS = [
  { nombre: 'enfocar', ok: (a) => a.tipo === 'lote' },
  { nombre: 'enfocar', ok: (a) => a.tipo === 'lote' && /L01|p[eé]rez/i.test(String(a.id)) },
  { nombre: 'explicar_tramo', ok: () => true },
  { nombre: 'avisar', ok: (a) => /camioner/.test(String(a.a)) },
  { nombre: 'otra_ruta', ok: (a) => /3/.test(String(a.camion)) },
];
const medidas = [];
let aciertos = 0;
let aciertosModelo = 0;
for (const hora of [34, 63]) {
  const control = crearControl();
  control.aprobarPlan(true);
  avanzarHasta(control, hora);
  const ui = uiFalsa();
  const acciones = crearAcciones(control, ui);
  // "Ese camino": on Saturday the coordinator has the cut segment selected on the map.
  const corte = tramoCortadoRelevante(control.mundo, control.estado, control.h);
  if (corte) control.seleccion = { tipo: 'tramo', k: corte.k };
  console.log(`\n=== ${control.mundo.horas[hora]} ===`);
  for (let i = 0; i < SUGERIDAS.length; i++) {
    const r = await pedir({ tipo: 'pregunta', pregunta: SUGERIDAS[i], contexto: contextoIA(control), historial: [] });
    medidas.push(r);
    const delModelo = r.acciones.find((a) => a.nombre === ESPERADAS[i].nombre && ESPERADAS[i].ok(a.args));
    if (delModelo) aciertosModelo++;
    // Same safety net as the app: with no action from the model, the keyword matcher supplies it.
    if (!r.acciones.length) r.acciones = responderSinModelo(control, SUGERIDAS[i]).acciones.map((a) => ({ ...a, red: true }));
    const esperada = r.acciones.find((a) => a.nombre === ESPERADAS[i].nombre && ESPERADAS[i].ok(a.args));
    if (esperada) aciertos++;
    const resultados = r.acciones.map((a) => acciones.ejecutar(a.nombre, a.args));
    console.log(`\n> ${SUGERIDAS[i]}`);
    console.log(`  [${esperada ? 'OK' : 'FALLA'}] acciones: ${r.acciones.map((a) => `${a.nombre}(${JSON.stringify(a.args)})${a.red ? ' [red de seguridad]' : ''}`).join(', ') || 'ninguna'}  | primero ${r.primero_ms} ms, total ${r.total_ms} ms${r.error ? ` | error ${r.error}` : ''}`);
    console.log(`  ${r.texto.replace(/\n+/g, ' ')}`);
    for (const x of resultados) if (x.texto) console.log(`  => ${x.texto}`);
  }
}

// ---- Proactive texts.
console.log('\n=== Avisos proactivos ===');
const control = crearControl();
const ui = uiFalsa();
const momentos = [];
avanzarHasta(control, control.mundo.n - 1, (m) => {
  const g = GUION[m.id](control);
  g.acciones?.(ui);
  momentos.push({ m, g });
  if (g.decision) g.decision.alResolver(g.decision.porDefecto, ui);
});
const medidasMomento = [];
for (const { m, g } of momentos.filter((x) => ['alerta', 'replan', 'corte', 'balance'].includes(x.m.id))) {
  const r = await pedir({ tipo: 'momento', momento: m.id, titulo: m.titulo, hechos: g.hechos, respaldo: g.texto });
  medidasMomento.push(r);
  console.log(`\n[${m.id}] primero ${r.primero_ms} ms, total ${r.total_ms} ms, ${r.texto.split(/\s+/).length} palabras${r.error ? ` | error ${r.error}` : ''}\n${r.texto}`);
}

// ---- Conditions
console.log('\n=== Condiciones ===');
const primeros = medidas.map((r) => r.primero_ms ?? Infinity);
const totales = medidas.map((r) => r.total_ms);
linea(aciertos === 10, `frases con la accion esperada: ${aciertos} de 10 (5 frases en 2 momentos); el modelo solo, sin la red de seguridad: ${aciertosModelo} de 10`);
linea(Math.max(...primeros) < 3000, `la respuesta empieza en menos de 3 s: maximo ${Math.max(...primeros)} ms, media ${media(primeros.filter(Number.isFinite))} ms en 10 pruebas`);
linea(media(totales) < 8000, `termina en menos de 8 s en promedio: media ${media(totales)} ms, maximo ${Math.max(...totales)} ms`);
console.log(`[DATO] avisos proactivos: primero ${media(medidasMomento.map((r) => r.primero_ms ?? 0))} ms y total ${media(medidasMomento.map((r) => r.total_ms))} ms en promedio`);

// The key must not appear in anything the browser can download.
const clave = (existsSync(join(RAIZ, '.env')) ? readFileSync(join(RAIZ, '.env'), 'utf8') : '').match(/^GEMINI_API_KEY=(.+)$/m)?.[1]?.trim() ?? process.env.GEMINI_API_KEY ?? '';
const archivos = [];
const recorrer = (dir) => {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) recorrer(p);
    else archivos.push(p);
  }
};
recorrer(join(RAIZ, 'app'));
const conClave = clave ? archivos.filter((p) => readFileSync(p, 'utf8').includes(clave)) : [];
const conNombre = archivos.filter((p) => !p.includes('vendor') && /GEMINI_API_KEY|x-goog-api-key|generativelanguage/.test(readFileSync(p, 'utf8')));
const servido = await fetch(`${BASE}/.env`);
const servidoRaiz = await fetch(`${BASE}/../.env`);
linea(clave.length > 0 && conClave.length === 0 && conNombre.length === 0 && servido.status === 404 && servidoRaiz.status !== 200, `la clave no esta en el codigo que llega al navegador: ${archivos.length} archivos de app/ revisados, ${conClave.length} con la clave, ${conNombre.length} con llamadas directas al modelo; GET /.env responde ${servido.status}`);
