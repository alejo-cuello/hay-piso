// Repeats the section 3 queries on the saved raw files and compares with the reference values.
import { readFileSync } from 'node:fs';
import { largoKm, redondear } from './lib/geo.mjs';
import { clasificar, esCirculable, CLASES } from './lib/clases.mjs';

const leer = (f) => JSON.parse(readFileSync(new URL(`../data/raw/${f}`, import.meta.url)));
const filas = [];
const cmp = (nombre, valor, ref, tol = 0.05) => {
  const dif = ref === 0 ? Math.abs(valor) : Math.abs(valor - ref) / Math.abs(ref);
  filas.push({ nombre, valor: redondear(valor, 3), ref, 'dif%': redondear(dif * 100, 2), ok: dif <= tol });
};

// --- 3.1 OpenStreetMap
const red = leer('red.json');
const vias = red.elements.filter((e) => e.type === 'way');
cmp('vias totales', vias.length, 2509);
const coords = (w) => w.geometry.map((g) => [g.lon, g.lat]);
const circ = vias.filter((w) => esCirculable(w.tags));
cmp('vias de circulacion', circ.length, 2209);

const REF = {
  tierra: [1181, 3154.9], tierra_inferida: [206, 96.5], asfalto: [176, 227.6],
  asfalto_inferido: [96, 30.5], ripio: [6, 6.5], urbano: [544, 315.4],
};
const porClase = Object.fromEntries(CLASES.map((c) => [c, { n: 0, km: 0 }]));
const sinClase = {};
for (const w of circ) {
  const c = clasificar(w.tags);
  if (!c) {
    const k = `${w.tags.highway}|${w.tags.surface ?? ''}`;
    sinClase[k] = (sinClase[k] ?? 0) + 1;
    continue;
  }
  porClase[c].n++;
  porClase[c].km += largoKm(coords(w));
}
for (const c of CLASES) {
  cmp(`${c} vias`, porClase[c].n, REF[c][0]);
  cmp(`${c} km`, porClase[c].km, REF[c][1]);
}
console.log('sin clase:', sinClase);

const usos = new Map();
for (const w of circ) for (const n of new Set(w.nodes)) usos.set(n, (usos.get(n) ?? 0) + 1);
cmp('nodos', usos.size, 9384);
cmp('cruces (nodo en 2+ vias)', [...usos.values()].filter((v) => v >= 2).length, 3934);

const agua = vias.filter((w) => w.tags.waterway);
cmp('cursos de agua', agua.length, 264);
const REF_AGUA = { river: [11, 177.8], stream: [73, 166.5], canal: [54, 88.7], drain: [107, 62.0], ditch: [19, 40.6] };
for (const [t, [n, km]] of Object.entries(REF_AGUA)) {
  const sel = agua.filter((w) => w.tags.waterway === t);
  cmp(`agua ${t} n`, sel.length, n);
  cmp(`agua ${t} km`, sel.reduce((s, w) => s + largoKm(coords(w)), 0), km);
}
const otrosAgua = {};
for (const w of agua) if (!REF_AGUA[w.tags.waterway]) otrosAgua[w.tags.waterway] = (otrosAgua[w.tags.waterway] ?? 0) + 1;
console.log('otros waterway:', otrosAgua);

const nodosAgua = new Set(agua.flatMap((w) => w.nodes));
cmp('vias que comparten nodo con agua', circ.filter((w) => w.nodes.some((n) => nodosAgua.has(n))).length, 10);
const puentes = circ.filter((w) => w.tags.bridge && w.tags.bridge !== 'no');
cmp('vias con bridge', puentes.length, 94);
const pa = puentes.filter((w) => ['asfalto', 'asfalto_inferido'].includes(clasificar(w.tags))).length;
cmp('puentes asfalto', pa, 74);
cmp('puentes tierra', puentes.filter((w) => ['tierra', 'tierra_inferida'].includes(clasificar(w.tags))).length, 20);

// --- 3.2 Open-Meteo archive, central cell
const cl = leer('clima-central.json');
const h = cl.hourly;
const sumaDia = (serie, dia) => h.time.reduce((s, t, i) => (t.startsWith(dia) ? s + (serie[i] ?? 0) : s), 0);
cmp('lluvia 30/08', sumaDia(h.precipitation, '2025-08-30'), 54.8);
cmp('lluvia 31/08', sumaDia(h.precipitation, '2025-08-31'), 34.9);
cmp('horas con lluvia', h.precipitation.filter((v) => v > 0).length, 28);
const iPico = h.precipitation.indexOf(Math.max(...h.precipitation));
console.log('pico:', h.time[iPico], h.precipitation[iPico], '| horas:', h.time.length, '| celda:', cl.latitude, cl.longitude);
cmp('pico mm', h.precipitation[iPico], 15.0);
const refHum = [0.349, 0.329, 0.4, 0.506, 0.469, 0.456, 0.442, 0.442];
h.time.forEach((t, i) => {
  if (t.endsWith('T12:00')) cmp(`humedad ${t.slice(5, 10)}`, h.soil_moisture_0_to_7cm[i], refHum[filas.filter((f) => f.nombre.startsWith('humedad')).length]);
});

// --- 3.3 previous runs
const pr = leer('corridas-ref.json').hourly;
const REF_PR = {
  precipitation: [54.8, 34.9], precipitation_previous_day1: [25.5, 47.4], precipitation_previous_day2: [19.2, 47.7],
  precipitation_previous_day3: [36.6, 68.1], precipitation_previous_day5: [16.4, 24.5],
};
for (const [serie, [a, b]] of Object.entries(REF_PR)) {
  const s = (dia) => pr.time.reduce((acc, t, i) => (t.startsWith(dia) ? acc + (pr[serie][i] ?? 0) : acc), 0);
  cmp(`${serie} 30/08`, s('2025-08-30'), a);
  cmp(`${serie} 31/08`, s('2025-08-31'), b);
}

// --- 3.4 live forecast, 3.5 elevation, 3.6 OSRM
const pv = leer('pronostico-vivo-2026-11-25.json').daily;
console.log('pronostico vivo:', pv.time.map((t, i) => `${t.slice(5)}:${pv.precipitation_sum[i]}`).join(' '));
console.log('elevacion:', leer('elevacion-ref.json').elevation);
const os = leer('osrm-ref.json');
cmp('osrm km', os.routes[0].distance / 1000, 19.4);

console.table(filas);
const mal = filas.filter((f) => !f.ok);
console.log(mal.length ? `FUERA DE TOLERANCIA: ${mal.map((f) => f.nombre).join(', ')}` : 'TODO DENTRO DEL 5%');
