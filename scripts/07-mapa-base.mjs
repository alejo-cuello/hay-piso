// Map backdrop that needs no tile server: waterways (from the saved network) and town names.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ruta, leerJson, escribirJson, escribirGeojson } from './lib/io.mjs';
import { CENTRO, haversineKm, redondear } from './lib/geo.mjs';

const red = leerJson('data/raw/red.json');
const cursos = red.elements.filter((e) => e.type === 'way' && e.tags.waterway);
escribirGeojson(
  'data/agua.geojson',
  cursos.map((c) => ({
    type: 'Feature',
    properties: { id: c.id, tipo: c.tags.waterway, nombre: c.tags.name ?? null },
    geometry: { type: 'LineString', coordinates: c.geometry.map((g) => [redondear(g.lon, 5), redondear(g.lat, 5)]) },
  })),
  { fuente: 'OpenStreetMap via Overpass (ODbL)' },
);

// Town names: a separate, small Overpass query (place nodes only), saved once.
const archivo = 'data/raw/localidades.json';
let crudo;
if (existsSync(ruta(archivo))) crudo = JSON.parse(readFileSync(ruta(archivo), 'utf8'));
else {
  const consulta = '[out:json][timeout:60];node["place"~"^(city|town|village|hamlet)$"](around:34000,-33.09,-61.79);out;';
  const r = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'User-Agent': 'hay-piso-validacion/0.1', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(consulta)}`,
  });
  if (!r.ok) throw new Error(`Overpass ${r.status}`);
  const txt = await r.text();
  writeFileSync(ruta(archivo), txt);
  crudo = JSON.parse(txt);
}
const localidades = crudo.elements
  .filter((e) => e.tags?.name)
  .map((e) => ({
    nombre: e.tags.name,
    tipo: e.tags.place,
    lon: redondear(e.lon, 5),
    lat: redondear(e.lat, 5),
    km: redondear(haversineKm(CENTRO.lon, CENTRO.lat, e.lon, e.lat), 1),
  }))
  .sort((a, b) => a.km - b.km);
escribirJson('data/localidades.json', { fuente: 'OpenStreetMap via Overpass (ODbL)', localidades }, { compacto: false });
console.log(`cursos de agua: ${cursos.length} | localidades: ${localidades.length}`);
console.log(localidades.map((l) => `${l.nombre} (${l.tipo}, ${l.km} km)`).join(' | '));
