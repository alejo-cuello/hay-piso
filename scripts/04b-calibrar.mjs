// Step 4 calibration: grid search over the traffic light parameters, ranked by distance to the survey split.
// Usage: node scripts/04b-calibrar.mjs            (coarse grid)
import { leerJson, leerTramos } from './lib/io.mjs';
import { prepararCeldas, correr, evaluar } from './lib/evaluar.mjs';
import { PARAMETROS } from '../app/motor/parametros.js';

const celdas = prepararCeldas(leerJson('data/clima.json'));
const tramos = leerTramos().map((f) => f.properties);

const GRILLA = JSON.parse(process.argv[2] ?? 'null') ?? {
  vidaMediaBase: [4, 5, 6, 8, 10],
  extra: [1.5, 2.5, 4, 6],
  escalaM: [800, 1500, 2500],
  kHumedad: [0, 0.5, 1],
  terciario: [0.4, 0.6],
};
const claves = Object.keys(GRILLA);
const combos = claves.reduce((acc, k) => acc.flatMap((c) => GRILLA[k].map((v) => ({ ...c, [k]: v }))), [{}]);

const filas = [];
for (const c of combos) {
  const P = structuredClone(PARAMETROS);
  for (const [k, v] of Object.entries(c)) {
    if (k === 'extra' || k === 'escalaM') P.distanciaAgua[k] = v;
    else if (k === 'terciario') P.categoria.tertiary.secado = P.categoria.secondary.secado = v;
    else if (k === 'servicio') P.categoria.service.secado = v;
    else P[k] = v;
  }
  const m = evaluar(tramos, correr(tramos, celdas, P));
  const r = (v) => Math.round(v * 10) / 10;
  filas.push({
    ...c,
    ok: Object.entries(m.ok).filter(([, v]) => !v).map(([k]) => k).join(' ') || 'TODAS',
    verde: m.reabreVerde.map(r).join('/'),
    sinRojo: m.reabreSinRojo.map(r).join('/'),
    err: r(m.error),
    pico: r(m.rojoMinEnPico),
    sinReabrir: r(m.pctSinReabrir),
    amar: `${r(m.amarilloMin)}-${r(m.amarilloMax)}`,
    cambios: m.maxCambios,
    alt: m.reabreSinRojo.every((v, i) => Math.abs(v - [36, 41, 23][i]) <= 15) ? 'si' : 'no',
    fallas: Object.values(m.ok).filter((v) => !v).length,
  });
}
filas.sort((a, b) => a.fallas - b.fallas || (a.alt === 'si' ? 0 : 1) - (b.alt === 'si' ? 0 : 1) || a.err - b.err);
console.log(`${combos.length} combinaciones, ${filas.filter((f) => f.fallas === 0).length} cumplen todo, ${filas.filter((f) => f.fallas === 0 && f.alt === 'si').length} tambien con la lectura alternativa`);
console.table(filas.slice(0, 25).map(({ fallas, ...f }) => f));
