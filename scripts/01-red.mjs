// Step 1. Routable network: classify surface, split every way between junctions, measure each segment.
import { leerJson, escribirGeojson } from './lib/io.mjs';
import { largoKm, redondear } from './lib/geo.mjs';
import { clasificar, esCirculable, CLASES } from './lib/clases.mjs';

const red = leerJson('data/raw/red.json');
const vias = red.elements.filter((e) => e.type === 'way' && esCirculable(e.tags));

// A junction is a node used more than once across the circulation ways.
const usos = new Map();
for (const w of vias) for (const n of w.nodes) usos.set(n, (usos.get(n) ?? 0) + 1);

const tramos = [];
for (const w of vias) {
  const clase = clasificar(w.tags);
  let desde = 0;
  let k = 0;
  for (let i = 1; i < w.nodes.length; i++) {
    const esFin = i === w.nodes.length - 1;
    if (!esFin && usos.get(w.nodes[i]) < 2) continue;
    const coords = w.geometry.slice(desde, i + 1).map((g) => [g.lon, g.lat]);
    const km = largoKm(coords);
    if (km > 0) {
      tramos.push({
        type: 'Feature',
        properties: {
          id: `${w.id}-${k++}`,
          via: w.id,
          u: w.nodes[desde],
          v: w.nodes[i],
          clase,
          cat: w.tags.highway,
          km: redondear(km, 4),
          nombre: w.tags.name ?? w.tags.ref ?? null,
          ref: w.tags.ref ?? null, // route number (RP15, RP8-S...), used for the labels on the map
          puente: Boolean(w.tags.bridge && w.tags.bridge !== 'no'),
          // Private driveways and tracks are drawn and coloured, but routes never go through them.
          privado: ['private', 'no', 'customers'].includes(w.tags.access),
        },
        geometry: { type: 'LineString', coordinates: coords.map(([x, y]) => [redondear(x, 6), redondear(y, 6)]) },
      });
    }
    desde = i;
  }
}

escribirGeojson('data/tramos.geojson', tramos, {
  fuente: 'OpenStreetMap via Overpass (ODbL)',
  osm_base: red.osm3s.timestamp_osm_base,
});

// ---- Approval conditions
const REF = {
  tierra: [1181, 3154.9], tierra_inferida: [206, 96.5], asfalto: [176, 227.6],
  asfalto_inferido: [96, 30.5], ripio: [6, 6.5], urbano: [544, 315.4],
};
const tabla = CLASES.map((c) => {
  const delaClase = tramos.filter((t) => t.properties.clase === c);
  const nVias = new Set(delaClase.map((t) => t.properties.via)).size;
  const km = delaClase.reduce((s, t) => s + t.properties.km, 0);
  const d = (v, r) => redondear((Math.abs(v - r) / r) * 100, 2);
  return {
    clase: c, vias: nVias, refVias: REF[c][0], 'difVias%': d(nVias, REF[c][0]),
    km: redondear(km, 1), refKm: REF[c][1], 'difKm%': d(km, REF[c][1]), tramos: delaClase.length,
  };
});
console.table(tabla);

// Connected components weighted by kilometres (union-find).
const padre = new Map();
const raiz = (n) => {
  while (padre.get(n) !== n) {
    padre.set(n, padre.get(padre.get(n)));
    n = padre.get(n);
  }
  return n;
};
for (const t of tramos) for (const n of [t.properties.u, t.properties.v]) if (!padre.has(n)) padre.set(n, n);
for (const t of tramos) padre.set(raiz(t.properties.u), raiz(t.properties.v));
const kmComp = new Map();
for (const t of tramos) kmComp.set(raiz(t.properties.u), (kmComp.get(raiz(t.properties.u)) ?? 0) + t.properties.km);
const kmTotal = tramos.reduce((s, t) => s + t.properties.km, 0);
const mayor = Math.max(...kmComp.values());

const okClases = tabla.every((f) => f['difVias%'] < 5 && f['difKm%'] < 5);
const sinClase = tramos.filter((t) => !t.properties.clase).length;
const pctMayor = (mayor / kmTotal) * 100;
console.log(`tramos: ${tramos.length} | km: ${redondear(kmTotal, 1)} | componentes: ${kmComp.size}`);
console.log(`[${okClases ? 'OK' : 'FALLA'}] conteos y km por clase a menos de 5%`);
console.log(`[${sinClase === 0 ? 'OK' : 'FALLA'}] tramos sin clase: ${sinClase}`);
console.log(`[${pctMayor >= 99 ? 'OK' : 'FALLA'}] componente mayor: ${redondear(pctMayor, 2)}% de los km`);
