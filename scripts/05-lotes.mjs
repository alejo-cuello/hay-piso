// Step 5. Depot, sample lots and hour-by-hour routing.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ruta, escribirJson } from './lib/io.mjs';
import { CENTRO, haversineKm, puntoMedio, redondear } from './lib/geo.mjs';
import { cargarMundo } from './lib/mundo.mjs';
import { distancias, rutaLote, mismosTramos } from '../app/motor/ruteo.js';
import { VERDE, ROJO } from '../app/motor/semaforo.js';

const N_LOTES = 14;
const DIST_MIN_KM = 5;
const DIST_MAX_KM = 28;
const TEMPORAL = [59, 96]; // 30/08 11:00 to 01/09 00:00
const PICO = 79; // 31/08 07:00, hour with the most red kilometres

const M = cargarMundo();
const { tramos, geometrias, grafo, sims, horas } = M;
const colorEn = (h) => (k) => sims[k].color[h];
const todoVerde = () => VERDE;

// ---- Depot: the network node closest to the centre of Arteaga, on a paved or town street.
let acopioNodo = -1;
let dMin = Infinity;
let acopioCoord = null;
tramos.forEach((t, k) => {
  if (!['urbano', 'asfalto', 'asfalto_inferido'].includes(t.clase) || t.privado) return;
  for (const [nodo, c] of [[grafo.a[k], geometrias[k][0]], [grafo.b[k], geometrias[k].at(-1)]]) {
    const d = haversineKm(CENTRO.lon, CENTRO.lat, c[0], c[1]);
    if (d < dMin) [dMin, acopioNodo, acopioCoord] = [d, nodo, c];
  }
});

// ---- One shortest-path tree per hour from the depot.
const arbolVerde = distancias(grafo, acopioNodo, todoVerde);
const arboles = horas.map((_, h) => distancias(grafo, acopioNodo, colorEn(h)));

function analizar(k) {
  const base = rutaLote(grafo, acopioNodo, k, todoVerde, null, arbolVerde);
  if (!base) return null;
  const estado = []; // H usual route, A alternative, X no way out
  let conAmarillo = 0;
  for (let h = 0; h < horas.length; h++) {
    const c = colorEn(h);
    const r = rutaLote(grafo, acopioNodo, k, c, null, arboles[h]);
    if (!r) estado.push('X');
    else {
      estado.push(base.tramos.every((x) => c(x) !== ROJO) ? 'H' : 'A');
      if (h >= TEMPORAL[1] && r.amarillos.length) conAmarillo++;
    }
  }
  let racha = 0;
  let altTemporal = 0;
  for (let h = TEMPORAL[0]; h < TEMPORAL[1]; h++) {
    racha = estado[h] === 'A' ? racha + 1 : 0;
    altTemporal = Math.max(altTemporal, racha);
  }
  const corte = estado.indexOf('X');
  const reabre = estado.lastIndexOf('X') + 1;
  return { k, base, estado: estado.join(''), altTemporal, corte, reabre, conAmarillo };
}

// ---- Candidates: surveyed public earth roads, between 5 and 28 km from the depot.
const candidatos = [];
tramos.forEach((t, k) => {
  if (t.clase !== 'tierra' || t.privado || !['unclassified', 'tertiary'].includes(t.cat) || t.km < 0.8) return;
  const [lon, lat] = puntoMedio(geometrias[k]);
  const d = haversineKm(acopioCoord[0], acopioCoord[1], lon, lat);
  if (d < DIST_MIN_KM || d > DIST_MAX_KM) return;
  const a = analizar(k);
  if (!a || a.corte < 0) return;
  const rumbo = (Math.atan2(lon - acopioCoord[0], lat - acopioCoord[1]) * 180) / Math.PI;
  candidatos.push({ ...a, lon, lat, d, sector: Math.floor(((rumbo + 360 + 22.5) % 360) / 45) });
});

// ---- Selection: first the lots with a real alternative during the storm, then spread by direction and distance.
const SECTORES = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const elegidos = [];
const lejosDeElegidos = (c, km) => elegidos.every((e) => haversineKm(e.lon, e.lat, c.lon, c.lat) >= km);
const porSector = (s) => elegidos.filter((e) => e.sector === s).length;
const anillo = (c) => (c.d < 12 ? 0 : c.d < 20 ? 1 : 2); // near, middle, far
const bin = (c) => `${c.sector}-${anillo(c)}`;

const conAlternativa = candidatos.filter((c) => c.altTemporal >= 6).sort((a, b) => b.altTemporal - a.altTemporal || a.k - b.k);
for (const c of conAlternativa) {
  if (elegidos.length >= 4) break;
  if (porSector(c.sector) === 0 && lejosDeElegidos(c, 8)) elegidos.push(c);
}
// Fill the rest bin by bin (direction and ring), at most two lots per direction.
// Inside each bin, the candidate farthest from the lots already chosen.
const usados = new Set(elegidos.map(bin));
const ordenBins = [];
for (const vuelta of [0, 1]) for (let s = 0; s < 8; s++) ordenBins.push([s, (s + vuelta * 2 + (s % 2)) % 3]);
for (const [s, a] of ordenBins) {
  if (elegidos.length >= N_LOTES) break;
  if (porSector(s) >= 2 || usados.has(`${s}-${a}`)) continue;
  let mejor = null;
  let mejorD = -1;
  for (const c of candidatos) {
    if (c.sector !== s || anillo(c) !== a || elegidos.includes(c)) continue;
    const d = Math.min(...elegidos.map((e) => haversineKm(e.lon, e.lat, c.lon, c.lat)));
    if (d > mejorD) [mejor, mejorD] = [c, d];
  }
  if (!mejor) continue;
  elegidos.push(mejor);
  usados.add(`${s}-${a}`);
}

// ---- Fictional attributes. Pérez gets a lot with an alternative route (used by a test phrase of step 7).
const PRODUCTORES = ['Pérez', 'Giménez', 'Bertero', 'Tosello', 'Rinaldi', 'Vignolo', 'Dutto', 'Marconi', 'Bianchi', 'Ferrero', 'Gallo', 'Sosa', 'Ríos', 'Peralta'];
const TONELADAS = [720, 930, 540, 810, 450, 690, 630, 360, 600, 480, 780, 420, 540, 300];
const SILOBOLSA = [false, true, false, true, false, false, true, true, false, true, false, true, false, true];
// Day of the normal dispatch programme (0 = Thursday 28), two lots per day.
const DIA_PROGRAMADO = [2, 0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6, 6];

const lotes = elegidos.map((c, i) => {
  const t = tramos[c.k];
  return {
    id: `L${String(i + 1).padStart(2, '0')}`,
    productor: PRODUCTORES[i],
    nombre: `Lote de ${PRODUCTORES[i]}`,
    cultivo: 'maíz tardío',
    toneladas: TONELADAS[i],
    silobolsa: SILOBOLSA[i],
    dia_programado: DIA_PROGRAMADO[i],
    lon: redondear(c.lon, 6),
    lat: redondear(c.lat, 6),
    tramo_acceso: t.id,
    direccion: SECTORES[c.sector],
    dist_lineal_km: redondear(c.d, 1),
    ruta_habitual_km: redondear(c.base.km, 1),
    ruta_habitual: c.base.tramos.map((k) => tramos[k].id),
  };
});

// ---- Approval conditions
const linea = (ok, txt) => console.log(`[${ok ? 'OK' : 'FALLA'}] ${txt}`);
const hora = (h) => (h < 0 || h >= horas.length ? 'nunca' : horas[h].slice(5).replace('T', ' '));
console.log(`acopio: nodo a ${Math.round(dMin * 1000)} m del centro de Arteaga | candidatos: ${candidatos.length} | con alternativa de 6 horas o mas en el temporal: ${conAlternativa.length}`);
console.table(elegidos.map((c, i) => ({
  lote: lotes[i].id, productor: lotes[i].productor, t: lotes[i].toneladas, silo: lotes[i].silobolsa ? 'si' : 'no', dir: lotes[i].direccion,
  lineal: lotes[i].dist_lineal_km, ruta: lotes[i].ruta_habitual_km, agua: tramos[c.k].agua,
  'alt temporal (h)': c.altTemporal, 'sin salida desde': hora(c.corte), 'vuelve a salir': hora(c.reabre), 'h con amarillo': c.conAmarillo,
})));

linea(lotes.length >= 12 && lotes.length <= 15, `lotes: ${lotes.length} (pide 12 a 15), entre ${Math.min(...lotes.map((l) => l.dist_lineal_km))} y ${Math.max(...lotes.map((l) => l.dist_lineal_km))} km, en ${new Set(lotes.map((l) => l.direccion)).size} de 8 direcciones`);
linea(elegidos.every((c) => c.base), `con todo verde, lotes con ruta: ${elegidos.filter((c) => c.base).length} de ${lotes.length}`);

// OSRM comparison for every lot (each request is saved once, keyed by the lot position).
const archivo = 'data/raw/osrm-lotes.json';
const osrm = existsSync(ruta(archivo)) ? JSON.parse(readFileSync(ruta(archivo), 'utf8')) : {};
let dentro = 0;
for (const l of lotes) {
  const clave = `${l.lon},${l.lat}`;
  if (!osrm[clave]) {
    const url = `https://router.project-osrm.org/route/v1/driving/${clave};${acopioCoord[0]},${acopioCoord[1]}?overview=false`;
    osrm[clave] = { url, respuesta: await (await fetch(url, { headers: { 'User-Agent': 'hay-piso-validacion/0.1' } })).json() };
    writeFileSync(ruta(archivo), JSON.stringify(osrm, null, 1));
    await new Promise((ok) => setTimeout(ok, 1200));
  }
  const km = osrm[clave].respuesta.routes[0].distance / 1000;
  l.osrm_km = redondear(km, 1);
  const dif = (Math.abs(l.ruta_habitual_km - km) / km) * 100;
  if (dif < 20) dentro++;
  console.log(`   ${l.id}: ruteo propio ${l.ruta_habitual_km} km, OSRM ${l.osrm_km} km, diferencia ${redondear(dif, 1)}%`);
}
linea(dentro >= 3, `lotes a menos de 20% de la distancia de OSRM: ${dentro} de ${lotes.length} (pide 3 de prueba)`);

const conAlt = elegidos.filter((c) => c.altTemporal >= 6);
linea(conAlt.length >= 2, `lotes con la ruta habitual cortada y alternativa por 6 horas o mas en el temporal: ${conAlt.length} (pide 2): ${conAlt.map((c) => `${lotes[elegidos.indexOf(c)].id} ${c.altTemporal} h`).join(', ')}`);
const conAm = elegidos.filter((c) => c.conAmarillo > 0);
linea(conAm.length >= 1, `lotes con ruta por un tramo amarillo durante la reapertura: ${conAm.length} (pide 1)`);
const sinSalida = elegidos.filter((c) => c.estado[PICO] === 'X').length;
console.log(`[DATO] lotes sin salida en el pico (${hora(PICO)}): ${sinSalida} de ${lotes.length}`);
console.log('[DATO] lotes sin salida por hora:', [66, 70, 72, 79, 96, 108, 120, 132, 144, 168, 191].map((h) => `${hora(h)}=${elegidos.filter((c) => c.estado[h] === 'X').length}`).join(' | '));
for (const c of conAlt) {
  const i = elegidos.indexOf(c);
  const h0 = c.estado.indexOf('A', TEMPORAL[0]);
  const alt = rutaLote(grafo, acopioNodo, c.k, colorEn(h0), null, arboles[h0]);
  const cortado = c.base.tramos.find((k) => sims[k].color[h0] === ROJO);
  console.log(`   ${lotes[i].id} ${lotes[i].productor}: habitual ${redondear(c.base.km, 1)} km se corta ${hora(h0)} en ${tramos[cortado].id} (${tramos[cortado].agua}); alternativa de ${redondear(alt.km, 1)} km; iguales: ${mismosTramos(alt, c.base)}`);
}

const camioneros = ['Rubén', 'Marcelo', 'Hugo', 'Daniel', 'Sergio', 'Oscar', 'Walter', 'Néstor', 'Fabián', 'Gustavo', 'Claudio', 'Raúl'];
escribirJson('data/lotes.json', {
  nota: 'Depot, lots, producers and trucks are fictional sample data placed on real roads.',
  acopio: { nombre: 'Acopio Arteaga (ficticio)', lon: acopioCoord[0], lat: acopioCoord[1], nodo: [...grafo.indice.entries()].find(([, i]) => i === acopioNodo)[0] },
  flota: camioneros.map((nombre, i) => ({ id: `C${i + 1}`, numero: i + 1, chofer: nombre, capacidad_t: 30 })),
  lotes,
}, { compacto: false });
