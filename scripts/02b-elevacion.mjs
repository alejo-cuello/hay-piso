// Elevation test (guide 3.5): does the Open-Meteo elevation model tell the low ground of the zone apart?
// Sample of 150 points on waterways and 150 points on earth roads far from water. For each one, its
// height relative to six points 1.2 km around it. If the model saw the low ground, the waterway points
// would sit clearly below their surroundings.
//
// Budget: 2,100 coordinates. Open-Meteo counts every coordinate against the hourly limit (5,000), so the
// first version of this test (a 16,000-point grid) exhausted it. Every answer is saved as soon as it arrives.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ruta, leerJson, leerTramos } from './lib/io.mjs';
import { CENTRO, aMetros, aLonLat, haversineKm, largoKm, puntoMedio, redondear } from './lib/geo.mjs';
import { esTierra } from './lib/clases.mjs';

const ARCHIVO = 'data/raw/elevacion-muestra.json';
const RADIO_VECINOS_M = 1200;
const N = 150;

function puntoEn(coords, f) {
  const total = largoKm(coords);
  let acum = 0;
  for (let i = 1; i < coords.length; i++) {
    const d = haversineKm(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]);
    if (acum + d >= total * f && d > 0) {
      const g = (total * f - acum) / d;
      return [coords[i - 1][0] + g * (coords[i][0] - coords[i - 1][0]), coords[i - 1][1] + g * (coords[i][1] - coords[i - 1][1])];
    }
    acum += d;
  }
  return coords[coords.length - 1];
}
const cada = (lista, n) => lista.filter((_, i) => i % Math.max(1, Math.floor(lista.length / n)) === 0).slice(0, n);
const dentro = (p) => haversineKm(CENTRO.lon, CENTRO.lat, p[0], p[1]) < 30;

// Waterway points: one per kilometre, then an even sample.
const cursos = leerJson('data/raw/red.json').elements.filter((e) => e.type === 'way' && e.tags.waterway);
const todosAgua = [];
for (const c of cursos) {
  const coords = c.geometry.map((g) => [g.lon, g.lat]);
  const km = largoKm(coords);
  for (let d = 0.5; d < km; d += 1) {
    const p = puntoEn(coords, d / km);
    if (dentro(p)) todosAgua.push({ p, grupo: ['river', 'stream'].includes(c.tags.waterway) ? 'rios y arroyos' : 'canales, desagues y zanjas' });
  }
}
const agua = [...cada(todosAgua.filter((a) => a.grupo === 'rios y arroyos'), 90), ...cada(todosAgua.filter((a) => a.grupo !== 'rios y arroyos'), 60)];

// Road points: earth segments more than 1.5 km away from any waterway.
const lejos = cada(
  leerTramos().filter((f) => esTierra(f.properties.clase) && f.properties.agua_dist_m > 1500).map((f) => ({ p: puntoMedio(f.geometry.coordinates), grupo: 'caminos lejos del agua' })).filter((x) => dentro(x.p)),
  N,
);

const muestra = [...agua, ...lejos];
const coordenadas = [];
for (const m of muestra) {
  const [x, y] = aMetros(m.p);
  coordenadas.push(m.p);
  for (let k = 0; k < 6; k++) coordenadas.push(aLonLat([x + RADIO_VECINOS_M * Math.cos((k * Math.PI) / 3), y + RADIO_VECINOS_M * Math.sin((k * Math.PI) / 3)]));
}

const guardado = existsSync(ruta(ARCHIVO)) ? JSON.parse(readFileSync(ruta(ARCHIVO), 'utf8')) : { fuente: 'Open-Meteo Elevation API (Copernicus DEM GLO-90)', elevaciones: [] };
for (let k = guardado.elevaciones.length; k < coordenadas.length; k += 100) {
  const parte = coordenadas.slice(k, k + 100);
  const url = `https://api.open-meteo.com/v1/elevation?latitude=${parte.map((p) => p[1].toFixed(5)).join(',')}&longitude=${parte.map((p) => p[0].toFixed(5)).join(',')}`;
  const r = await fetch(url);
  if (!r.ok) {
    console.log(`Open-Meteo respondio ${r.status} (${r.headers.get('retry-after') ?? '?'} s para reintentar). Guardados ${guardado.elevaciones.length} de ${coordenadas.length}. Volver a correr mas tarde.`);
    process.exit(1);
  }
  if (k === 0) console.log(`costo de una consulta de 100 coordenadas: ${r.headers.get('x-ratelimit-cost')} | limite ${r.headers.get('x-ratelimit-limit')} por ${r.headers.get('x-ratelimit-window')} s`);
  guardado.elevaciones.push(...(await r.json()).elevation);
  guardado.coordenadas = coordenadas.slice(0, guardado.elevaciones.length).map((p) => [redondear(p[0], 5), redondear(p[1], 5)]);
  writeFileSync(ruta(ARCHIVO), JSON.stringify(guardado));
  await new Promise((ok) => setTimeout(ok, 400));
}

// Relative height of each sample point: its elevation minus the mean of its six neighbours.
const e = guardado.elevaciones;
const relativa = muestra.map((m, i) => ({ grupo: m.grupo, v: e[i * 7] - (e[i * 7 + 1] + e[i * 7 + 2] + e[i * 7 + 3] + e[i * 7 + 4] + e[i * 7 + 5] + e[i * 7 + 6]) / 6, elev: e[i * 7] }));
const stats = (v) => {
  const o = [...v].sort((a, b) => a - b);
  const q = (p) => o[Math.floor(p * (o.length - 1))];
  return { n: o.length, media: redondear(o.reduce((s, x) => s + x, 0) / o.length, 2), p10: redondear(q(0.1), 2), mediana: redondear(q(0.5), 2), p90: redondear(q(0.9), 2), 'mas bajos que su entorno %': Math.round((o.filter((x) => x < 0).length / o.length) * 100), 'al menos 2 m mas bajos %': Math.round((o.filter((x) => x <= -2).length / o.length) * 100) };
};
const de = (g) => relativa.filter((r) => r.grupo === g).map((r) => r.v);
console.log(`elevacion de la muestra: ${Math.min(...e)} a ${Math.max(...e)} m`);
console.log('altura relativa (metros respecto de 6 puntos a 1,2 km):');
console.table({ 'rios y arroyos': stats(de('rios y arroyos')), 'canales, desagues y zanjas': stats(de('canales, desagues y zanjas')), 'caminos lejos del agua': stats(de('caminos lejos del agua')) });
// Separation: probability that a random waterway point is lower (relative to its surroundings) than a random road point.
const auc = (a, b) => {
  let g = 0;
  for (const x of a) for (const y of b) g += x < y ? 1 : x === y ? 0.5 : 0;
  return redondear(g / (a.length * b.length), 3);
};
console.log('separacion (0,5 = no distingue; 1 = distingue siempre):');
console.log('  rios y arroyos contra caminos lejos del agua:', auc(de('rios y arroyos'), de('caminos lejos del agua')));
console.log('  canales, desagues y zanjas contra caminos lejos del agua:', auc(de('canales, desagues y zanjas'), de('caminos lejos del agua')));
