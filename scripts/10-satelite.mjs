// Downloads the satellite background once from the EOX WMS (layer s2cloudless_3857: 2016, CC BY 4.0).
// Usage: node scripts/10-satelite.mjs   (writes app/satelite/). The corners must match app/ui/satelite.js.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ruta } from './lib/io.mjs';

const destino = ruta('app/satelite');
mkdirSync(destino, { recursive: true });
const C = { lon: -61.79, lat: -33.09 };
const R = 6378137;
const mx = (lon) => (R * lon * Math.PI) / 180;
const my = (lat) => R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

const caja = (oeste, sur, este, norte) => ({ oeste, sur, este, norte });
const piezas = [{ nombre: 'amplia', ancho: 2560, ...caja(C.lon - 1.0, C.lat - 0.55, C.lon + 1.0, C.lat + 0.55) }];
for (const [n, dx, dy] of [['no', -1, 1], ['ne', 0, 1], ['so', -1, 0], ['se', 0, 0]]) {
  piezas.push({ nombre: n, ancho: 2560, ...caja(C.lon + dx * 0.36, C.lat + (dy - 1) * 0.30, C.lon + (dx + 1) * 0.36, C.lat + dy * 0.30) });
}

const indice = [];
for (const p of piezas) {
  const bbox = [mx(p.oeste), my(p.sur), mx(p.este), my(p.norte)];
  const alto = Math.round((p.ancho * (bbox[3] - bbox[1])) / (bbox[2] - bbox[0]));
  const url = `https://tiles.maps.eox.at/wms?service=WMS&version=1.1.1&request=GetMap&layers=s2cloudless_3857&styles=&srs=EPSG:3857&bbox=${bbox.join(',')}&width=${p.ancho}&height=${alto}&format=image/jpeg`;
  const r = await fetch(url, { headers: { 'User-Agent': 'hay-piso' }, signal: AbortSignal.timeout(120_000) });
  const tipo = r.headers.get('content-type') ?? '';
  const datos = Buffer.from(await r.arrayBuffer());
  if (!r.ok || !tipo.startsWith('image/jpeg') || datos[0] !== 0xff || datos[1] !== 0xd8) {
    throw new Error(`${p.nombre}: HTTP ${r.status} ${tipo} ${datos.subarray(0, 300).toString()}`);
  }
  writeFileSync(join(destino, `${p.nombre}.jpg`), datos);
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  indice.push({ archivo: `${p.nombre}.jpg`, oeste: r6(p.oeste), sur: r6(p.sur), este: r6(p.este), norte: r6(p.norte) });
  console.log(`${p.nombre}.jpg ${p.ancho}x${alto} ${Math.round(datos.length / 1024)} KB`);
}
console.log(JSON.stringify(indice));
