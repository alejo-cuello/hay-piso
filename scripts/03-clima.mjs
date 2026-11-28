// Step 3. Hourly rain and soil moisture per weather cell, cell per segment, and the forecast each day had.
import { existsSync, writeFileSync, readFileSync } from 'node:fs';
import { ruta, leerJson, escribirJson, leerTramos, escribirGeojson } from './lib/io.mjs';
import { CENTRO, haversineKm, puntoMedio, redondear } from './lib/geo.mjs';

const TZ = 'America%2FArgentina%2FBuenos_Aires';
const INICIO = '2025-08-28';
const FIN = '2025-09-04';
const PASO = 0.06;
const RADIO_CELDAS_KM = 35;
const C = { lat: -33.09, lon: -61.79 }; // same rounded centre as the tested queries

async function bajar(rel, url) {
  if (existsSync(ruta(rel))) return JSON.parse(readFileSync(ruta(rel), 'utf8'));
  for (let intento = 1; ; intento++) {
    const r = await fetch(url);
    if (r.ok) {
      const txt = await r.text();
      writeFileSync(ruta(rel), txt);
      return JSON.parse(txt);
    }
    if (intento === 4) throw new Error(`${r.status} ${url.slice(0, 120)}`);
    await new Promise((ok) => setTimeout(ok, 5000 * intento));
  }
}

// 11 rows by 13 columns every 0.06 degrees, centred on Arteaga.
const puntos = [];
for (let i = -5; i <= 5; i++) for (let j = -6; j <= 6; j++) puntos.push([redondear(C.lat + i * PASO, 4), redondear(C.lon + j * PASO, 4)]);

const LOTE = 48;
const respuestas = [];
for (let k = 0; k * LOTE < puntos.length; k++) {
  const parte = puntos.slice(k * LOTE, (k + 1) * LOTE);
  const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${parte.map((p) => p[0]).join(',')}&longitude=${parte.map((p) => p[1]).join(',')}&start_date=${INICIO}&end_date=${FIN}&hourly=precipitation,soil_moisture_0_to_7cm&timezone=${TZ}`;
  respuestas.push(...[await bajar(`data/raw/clima-grilla-${k}.json`, url)].flat());
}

// Open-Meteo answers with the position of the real cell: drop duplicates.
const porCelda = new Map();
for (const r of respuestas) {
  const id = `${r.latitude.toFixed(3)},${r.longitude.toFixed(3)}`;
  if (!porCelda.has(id)) porCelda.set(id, r);
}
const horas = respuestas[0].hourly.time;
const celdas = [...porCelda.values()]
  .map((r) => ({
    lat: r.latitude,
    lon: r.longitude,
    dist_km: redondear(haversineKm(CENTRO.lon, CENTRO.lat, r.longitude, r.latitude), 1),
    lluvia: r.hourly.precipitation,
    humedad: r.hourly.soil_moisture_0_to_7cm,
  }))
  // Soil moisture references of each cell: before the storm (first 48 hours) and at saturation (weekly maximum).
  .map((c) => ({
    ...c,
    hum_base: redondear(c.humedad.slice(0, 48).reduce((s, v) => s + v, 0) / 48, 3),
    hum_sat: Math.max(...c.humedad),
  }))
  .filter((c) => c.dist_km <= RADIO_CELDAS_KM)
  .sort((a, b) => a.dist_km - b.dist_km)
  .map((c, i) => ({ id: i, lat: c.lat, lon: c.lon, dist_km: c.dist_km, hum_base: c.hum_base, hum_sat: c.hum_sat, lluvia: c.lluvia, humedad: c.humedad }));

// ---- Forecast each day had (previous runs), for every kept cell.
const series = ['precipitation', ...[1, 2, 3, 4, 5, 6, 7].map((n) => `precipitation_previous_day${n}`)];
const urlPrev = `https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${celdas.map((c) => c.lat).join(',')}&longitude=${celdas.map((c) => c.lon).join(',')}&start_date=${INICIO}&end_date=${FIN}&hourly=${series.join(',')}&timezone=${TZ}`;
const prev = [await bajar('data/raw/corridas-grilla.json', urlPrev)].flat();
const prevCentral = await bajar(
  'data/raw/corridas-central.json',
  `https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${C.lat}&longitude=${C.lon}&start_date=${INICIO}&end_date=${FIN}&hourly=${series.join(',')}&timezone=${TZ}`,
);

const dias = [...new Set(horas.map((t) => t.slice(0, 10)))];
const diaDe = horas.map((t) => dias.indexOf(t.slice(0, 10)));

// View of the week as known on day D (index d): hour by hour, the rain expected for each hour.
// `previous_dayN` at a valid time is the value predicted N*24 hours earlier (Open-Meteo docs), so the
// forecast issued on D for D+k is previous_day{k}. For the hours of D itself the last forecast that was
// certainly available is the one issued on D-1 (previous_day1). Hours before D are null: they are history.
function vista(h, d) {
  return horas.map((_, i) => {
    const k = diaDe[i] - d;
    if (k < 0) return null;
    const v = h[`precipitation_previous_day${Math.max(1, k)}`][i];
    return v ?? 0;
  });
}
const sumaDia = (serie, d) => redondear(serie.reduce((s, v, i) => (diaDe[i] === d ? s + (v ?? 0) : s), 0), 1);

const pronosticos = {
  fuente: 'Open-Meteo Previous Runs API',
  lectura: 'emisiones[D].dias[X] = mm expected for day X according to the forecast issued on day D (previous_day{X-D}). horaria[celda][i] follows data/clima.json hours.',
  dias,
  emisiones: {},
};
for (let d = 0; d < dias.length; d++) {
  const vc = vista(prevCentral.hourly, d);
  pronosticos.emisiones[dias[d]] = {
    dias: Object.fromEntries(dias.slice(d + 1).map((x, k) => [x, sumaDia(vc, d + 1 + k)])),
    horaria: prev.map((p) => vista(p.hourly, d)),
  };
}
pronosticos.ocurrido = Object.fromEntries(dias.map((x, d) => [x, sumaDia(prevCentral.hourly.precipitation, d)]));

// The previous-runs grid is coarser than the archive grid: keep the mapping explicit.
pronosticos.celdas_pronostico = prev.map((p) => ({ lat: p.latitude, lon: p.longitude }));

escribirJson('data/clima.json', {
  fuente: 'Open-Meteo Historical Weather API',
  zona_horaria: 'America/Argentina/Buenos_Aires',
  unidades: { lluvia: 'mm por hora', humedad: 'm3/m3, 0 a 7 cm' },
  horas,
  celdas,
});
escribirJson('data/pronosticos.json', pronosticos);

// ---- Cell per segment: nearest cell to the segment midpoint.
const tramos = leerTramos();
for (const t of tramos) {
  const [lon, lat] = puntoMedio(t.geometry.coordinates);
  let mejor = 0;
  let dMin = Infinity;
  for (const c of celdas) {
    const d = haversineKm(lon, lat, c.lon, c.lat);
    if (d < dMin) [dMin, mejor] = [d, c.id];
  }
  t.properties.celda = mejor;
}
const meta = leerJson('data/tramos.geojson');
escribirGeojson('data/tramos.geojson', tramos, { fuente: meta.fuente, osm_base: meta.osm_base });

// ---- Approval conditions
const central = celdas[0];
const dia = (c, d) => redondear(c.lluvia.reduce((s, v, i) => (diaDe[i] === d ? s + v : s), 0), 1);
const iPico = central.lluvia.indexOf(Math.max(...central.lluvia));
const vacios = celdas.reduce((s, c) => s + c.lluvia.filter((v) => v == null).length + c.humedad.filter((v) => v == null).length, 0);
const rango = (f) => `${Math.min(...celdas.map(f))} a ${Math.max(...celdas.map(f))}`;
console.log(`puntos pedidos: ${puntos.length} | celdas distintas: ${porCelda.size} | a menos de ${RADIO_CELDAS_KM} km: ${celdas.length}`);
console.log(`celda central: ${central.lat}, ${central.lon} a ${central.dist_km} km`);
console.log(`rangos en las celdas: 30/08 ${rango((c) => dia(c, 2))} mm | 31/08 ${rango((c) => dia(c, 3))} mm | total ${rango((c) => redondear(dia(c, 2) + dia(c, 3), 1))} mm`);
console.log(`humedad: antes ${rango((c) => c.humedad[36])} | maxima ${rango((c) => Math.max(...c.humedad))}`);
console.log(`celdas de pronostico distintas: ${new Set(prev.map((p) => `${p.latitude},${p.longitude}`)).size}`);
console.log('pronostico visto el jueves 28:', pronosticos.emisiones['2025-08-28'].dias);
console.log('ocurrido:', pronosticos.ocurrido);
const usadas = new Set(tramos.map((t) => t.properties.celda)).size;
console.log(`celdas con al menos un tramo: ${usadas}`);
console.log(`[${celdas.length >= 44 && celdas.length <= 50 ? 'OK' : 'FALLA'}] celdas a menos de 35 km: ${celdas.length} (rango 44 a 50)`);
const okCentral = dia(central, 2) === 54.8 && dia(central, 3) === 34.9 && central.lluvia[iPico] === 15 && horas[iPico] === '2025-08-30T22:00';
console.log(`[${okCentral ? 'OK' : 'FALLA'}] celda central: ${dia(central, 2)} y ${dia(central, 3)} mm, pico ${central.lluvia[iPico]} mm en ${horas[iPico]}`);
console.log(`[${vacios === 0 && horas.length === 192 ? 'OK' : 'FALLA'}] valores vacios: ${vacios} en ${horas.length} horas`);
