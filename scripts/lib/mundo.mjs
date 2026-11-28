// Loads the processed data and runs the traffic light, the same way the app does in the browser.
import { leerJson } from './io.mjs';
import { prepararCeldas, correr } from './evaluar.mjs';
import { crearGrafo } from '../../app/motor/ruteo.js';
import { PARAMETROS } from '../../app/motor/parametros.js';

export function cargarMundo(P = PARAMETROS) {
  const features = leerJson('data/tramos.geojson').features;
  const tramos = features.map((f) => f.properties);
  const geometrias = features.map((f) => f.geometry.coordinates);
  const clima = leerJson('data/clima.json');
  const celdas = prepararCeldas(clima);
  const sims = correr(tramos, celdas, P);
  const grafo = crearGrafo(tramos);
  const porId = new Map(tramos.map((t, k) => [t.id, k]));
  return { P, tramos, geometrias, clima, celdas, sims, grafo, porId, horas: clima.horas };
}
