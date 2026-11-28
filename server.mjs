// Reference server for "¿Hay piso?". No dependencies: Node 20 or newer.
// Serves the static app, the processed data, the live forecast and the language model proxy.
// The model key lives only here (environment or .env): it never reaches the browser.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { pronosticoEnVivo } from './servidor/hoy.mjs';
import { estadoIA, responderIA, calentar } from './servidor/ia.mjs';

const RAIZ = fileURLToPath(new URL('.', import.meta.url));

// Minimal .env reader (KEY=value per line). Real environment variables win.
if (existsSync(join(RAIZ, '.env'))) {
  for (const linea of readFileSync(join(RAIZ, '.env'), 'utf8').split(/\r?\n/)) {
    const m = linea.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

// Command line: --puerto=8788 picks the port; --demora-ia=12000 delays every model answer (milliseconds),
// only to rehearse what the app does when the model is slow.
const arg = (nombre) => process.argv.find((a) => a.startsWith(`--${nombre}=`))?.split('=')[1];
const PUERTO = Number(arg('puerto') ?? process.env.PORT ?? 8787);
const DEMORA_IA_MS = Number(arg('demora-ia') ?? 0);
if (arg('modelo')) process.env.IA_MODELO = arg('modelo'); // --modelo=gemini-3.5-flash-lite, to compare models
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.geojson': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon', '.csv': 'text/csv; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
};
const COMPRIMIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.geojson', '.svg', '.csv', '.md']);
// Processed files the browser may read. Raw responses in data/raw are never served.
const DATOS = new Set(['tramos.geojson', 'agua.geojson', 'clima.json', 'pronosticos.json', 'lotes.json', 'eventos.json', 'localidades.json']);

const cache = new Map(); // path -> { mtimeMs, cuerpo, gzip }

async function archivo(res, req, ruta) {
  let info;
  try {
    info = await stat(ruta);
  } catch {
    return false;
  }
  if (!info.isFile()) return false;
  const ext = extname(ruta);
  let c = cache.get(ruta);
  if (!c || c.mtimeMs !== info.mtimeMs) {
    const cuerpo = await readFile(ruta);
    c = { mtimeMs: info.mtimeMs, cuerpo, gzip: COMPRIMIBLE.has(ext) ? gzipSync(cuerpo) : null };
    cache.set(ruta, c);
  }
  const gz = c.gzip && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
  res.writeHead(200, {
    'Content-Type': TIPOS[ext] ?? 'application/octet-stream',
    'Cache-Control': ruta.includes(`${sep}vendor${sep}`) ? 'public, max-age=604800' : 'no-cache',
    ...(gz ? { 'Content-Encoding': 'gzip' } : {}),
    Vary: 'Accept-Encoding',
  });
  res.end(gz ? c.gzip : c.cuerpo);
  return true;
}

function json(res, codigo, datos) {
  res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(datos));
}

async function cuerpoJson(req, limite = 200_000) {
  let total = 0;
  const partes = [];
  for await (const p of req) {
    total += p.length;
    if (total > limite) throw new Error('cuerpo demasiado grande');
    partes.push(p);
  }
  return JSON.parse(Buffer.concat(partes).toString('utf8') || '{}');
}

const servidor = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const p = decodeURIComponent(url.pathname);

    if (p === '/api/estado') return json(res, 200, { ia: estadoIA() });
    if (p === '/api/hoy') return json(res, 200, await pronosticoEnVivo(RAIZ));
    if (p === '/api/ia' && req.method === 'POST') {
      const cuerpo = await cuerpoJson(req);
      if (DEMORA_IA_MS) await new Promise((ok) => setTimeout(ok, DEMORA_IA_MS));
      return await responderIA(req, res, cuerpo);
    }
    if (p.startsWith('/api/')) return json(res, 404, { error: 'no existe' });

    if (p.startsWith('/data/')) {
      const nombre = p.slice(6);
      if (DATOS.has(nombre) && (await archivo(res, req, join(RAIZ, 'data', nombre)))) return;
      return json(res, 404, { error: 'no existe' });
    }

    const rel = normalize(p === '/' ? '/index.html' : p);
    const ruta = join(RAIZ, 'app', rel);
    if (!ruta.startsWith(join(RAIZ, 'app'))) return json(res, 403, { error: 'prohibido' });
    if (await archivo(res, req, ruta)) return;
    json(res, 404, { error: 'no existe' });
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 500, { error: 'error interno' });
    else res.end();
  }
});

servidor.listen(PUERTO, () => {
  const ia = estadoIA();
  console.log(`¿Hay piso? en http://localhost:${PUERTO}`);
  console.log(ia.disponible ? `IA: ${ia.proveedor} / ${ia.modelo}` : 'IA: sin modelo configurado (la app usa los textos de respaldo)');
  if (ia.disponible) calentar().then((nivel) => console.log(nivel ? `IA: lista, nivel de pensamiento ${nivel}` : 'IA: el modelo no respondió al arrancar; la app usa el respaldo si sigue así'));
});
