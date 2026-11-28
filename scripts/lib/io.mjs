import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
export const ruta = (rel) => RAIZ + rel;

export const leerJson = (rel) => JSON.parse(readFileSync(ruta(rel), 'utf8'));

export function escribirJson(rel, datos, { compacto = true } = {}) {
  mkdirSync(dirname(ruta(rel)), { recursive: true });
  writeFileSync(ruta(rel), compacto ? JSON.stringify(datos) : JSON.stringify(datos, null, 2));
}

// GeoJSON with one feature per line, so diffs and line-based tools stay usable.
export function escribirGeojson(rel, features, extra = {}) {
  const cab = JSON.stringify({ type: 'FeatureCollection', ...extra, features: [] }).replace('[]}', '[');
  writeFileSync(ruta(rel), `${cab}\n${features.map((f) => JSON.stringify(f)).join(',\n')}\n]}\n`);
}

export const leerTramos = () => leerJson('data/tramos.geojson').features;
