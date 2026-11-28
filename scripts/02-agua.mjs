// Step 2. Water crossings by geometry (roads and waterways do not share nodes in OSM).
import { leerJson, leerTramos, escribirGeojson } from './lib/io.mjs';
import { aMetros, aLonLat, cruceSegmentos, distSegmentos, redondear } from './lib/geo.mjs';
import { esTierra } from './lib/clases.mjs';

// Final value after adjustment: an earth segment within this distance of a waterway is "near water".
export const DIST_CERCA_M = 150;
const BUSQUEDA_M = [1000, 3000, 9000]; // widening search; beyond the last one the distance is stored as null
const CELDA_M = 250;
const PESO = { river: 5, stream: 4, canal: 3, drain: 2, ditch: 1 };

const red = leerJson('data/raw/red.json');
const cursos = red.elements.filter((e) => e.type === 'way' && e.tags.waterway);

// Spatial index of waterway segments.
const grilla = new Map();
const clave = (cx, cy) => `${cx},${cy}`;
const segAgua = [];
for (const c of cursos) {
  const pts = c.geometry.map((g) => aMetros([g.lon, g.lat]));
  for (let i = 1; i < pts.length; i++) {
    const s = {
      a: pts[i - 1], b: pts[i], curso: c.id, tipo: c.tags.waterway,
      nombre: c.tags.name ?? null, alcantarilla: c.tags.tunnel === 'culvert',
    };
    const idx = segAgua.push(s) - 1;
    const [x0, x1] = [Math.min(s.a[0], s.b[0]), Math.max(s.a[0], s.b[0])];
    const [y0, y1] = [Math.min(s.a[1], s.b[1]), Math.max(s.a[1], s.b[1])];
    for (let cx = Math.floor(x0 / CELDA_M); cx <= Math.floor(x1 / CELDA_M); cx++) {
      for (let cy = Math.floor(y0 / CELDA_M); cy <= Math.floor(y1 / CELDA_M); cy++) {
        const k = clave(cx, cy);
        if (!grilla.has(k)) grilla.set(k, []);
        grilla.get(k).push(idx);
      }
    }
  }
}

function candidatos(a, b, margen) {
  const vistos = new Set();
  const x0 = Math.floor((Math.min(a[0], b[0]) - margen) / CELDA_M);
  const x1 = Math.floor((Math.max(a[0], b[0]) + margen) / CELDA_M);
  const y0 = Math.floor((Math.min(a[1], b[1]) - margen) / CELDA_M);
  const y1 = Math.floor((Math.max(a[1], b[1]) + margen) / CELDA_M);
  for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) for (const i of grilla.get(clave(cx, cy)) ?? []) vistos.add(i);
  return vistos;
}

const tramos = leerTramos();
for (const t of tramos) {
  const pts = t.geometry.coordinates.map(aMetros);
  let dist = Infinity;
  const cruces = [];
  for (const margen of BUSQUEDA_M) {
    for (let i = 1; i < pts.length; i++) {
      for (const idx of candidatos(pts[i - 1], pts[i], margen)) {
        const s = segAgua[idx];
        const p = cruceSegmentos(pts[i - 1], pts[i], s.a, s.b);
        if (p) {
          dist = 0;
          if (!cruces.some((c) => c.curso === s.curso)) cruces.push({ ...s, p });
        } else {
          dist = Math.min(dist, distSegmentos(pts[i - 1], pts[i], s.a, s.b));
        }
      }
    }
    if (dist <= margen) break;
  }
  const p = t.properties;
  p.agua_dist_m = dist <= BUSQUEDA_M.at(-1) ? Math.round(dist) : null;
  p.cruza = cruces.length > 0;
  if (p.cruza) {
    const principal = cruces.reduce((m, c) => (PESO[c.tipo] > PESO[m.tipo] ? c : m));
    // Structure at the crossing: bridge tagged on the road, culvert tagged on the waterway, or nothing mapped.
    const obra = p.puente ? 'puente' : cruces.every((c) => c.alcantarilla) ? 'alcantarilla' : 'sin_obra';
    p.agua_tipo = principal.tipo;
    p.agua_nombre = principal.nombre;
    p.agua_obra = obra;
    p.agua_cruces = cruces.map((c) => aLonLat(c.p).map((v) => redondear(v, 6)));
  } else {
    p.agua_tipo = null;
    p.agua_nombre = null;
    p.agua_obra = null;
    p.agua_cruces = [];
  }
  // Water exposure used by the traffic light, from worst to none.
  p.agua = p.cruza
    ? (p.agua_obra === 'puente' ? 'puente' : p.agua_obra === 'alcantarilla' ? 'alcantarilla' : 'vado')
    : (p.agua_dist_m !== null && p.agua_dist_m <= DIST_CERCA_M ? 'cerca' : 'no');
  p.vulnerable = p.agua === 'vado' || p.agua === 'alcantarilla' || p.agua === 'cerca';
}

const meta = leerJson('data/tramos.geojson');
escribirGeojson('data/tramos.geojson', tramos, { fuente: meta.fuente, osm_base: meta.osm_base });

// ---- Approval conditions
const tierra = tramos.filter((t) => esTierra(t.properties.clase));
const kmT = tierra.reduce((s, t) => s + t.properties.km, 0);
const km = (f) => tierra.filter(f).reduce((s, t) => s + t.properties.km, 0);
const fila = (nombre, f) => ({ nombre, tramos: tierra.filter(f).length, km: redondear(km(f), 1), '%km': redondear((km(f) / kmT) * 100, 1) });
console.table([
  fila('vado (cruza, sin obra mapeada)', (t) => t.properties.agua === 'vado'),
  fila('alcantarilla', (t) => t.properties.agua === 'alcantarilla'),
  fila('puente', (t) => t.properties.agua === 'puente'),
  fila(`cerca (<= ${DIST_CERCA_M} m, sin cruzar)`, (t) => t.properties.agua === 'cerca'),
  fila('sin exposicion', (t) => t.properties.agua === 'no'),
  fila('VULNERABLE', (t) => t.properties.vulnerable),
]);
for (const d of [50, 100, 150, 200, 300, 500]) {
  const k = km((t) => t.properties.cruza ? t.properties.agua !== 'puente' : t.properties.agua_dist_m !== null && t.properties.agua_dist_m <= d);
  console.log(`  distancia ${d} m -> ${redondear((k / kmT) * 100, 1)}% de los km de tierra vulnerables`);
}
const pct = (km((t) => t.properties.vulnerable) / kmT) * 100;
console.log(`cruces por tipo (todas las clases):`, tramos.filter((t) => t.properties.cruza).reduce((a, t) => ((a[t.properties.agua_tipo] = (a[t.properties.agua_tipo] ?? 0) + 1), a), {}));
console.log(`tramos que cruzan: ${tramos.filter((t) => t.properties.cruza).length} (tierra: ${tierra.filter((t) => t.properties.cruza).length})`);
console.log(`[${pct >= 3 && pct <= 40 ? 'OK' : 'FALLA'}] km de tierra vulnerables al agua: ${redondear(pct, 1)}% (rango 3% a 40%)`);

// Five random crossings to compare with a map (fixed seed so the sample is repeatable).
let semilla = 20251128;
const azar = () => ((semilla = (semilla * 1664525 + 1013904223) % 4294967296) / 4294967296);
const conCruce = tierra.filter((t) => t.properties.cruza);
const muestra = [];
while (muestra.length < 5) {
  const t = conCruce[Math.floor(azar() * conCruce.length)];
  if (!muestra.includes(t)) muestra.push(t);
}
console.log('Muestra para revisar en el mapa:');
for (const t of muestra) {
  const [lon, lat] = t.properties.agua_cruces[0];
  console.log(`  ${t.properties.id} | ${t.properties.cat} | ${t.properties.agua_tipo} ${t.properties.agua_nombre ?? ''} | ${t.properties.agua_obra} | https://www.openstreetmap.org/#map=17/${lat}/${lon}`);
}
