// Live forecast for the "Hoy" closing: hourly rain and soil moisture for every weather cell
// (7 days back; today and the 7 following days) and the 16-day daily forecast of the central cell.
// Cached in memory, with the last good answer and a saved snapshot as fallbacks.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const TZ = 'America%2FArgentina%2FBuenos_Aires';
const MINUTOS_CACHE = 30;
let memoria = null; // { cuando, datos }

async function pedir(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new Error(`Open-Meteo ${r.status}`);
  return r.json();
}

export async function pronosticoEnVivo(raiz) {
  if (memoria && Date.now() - memoria.cuando < MINUTOS_CACHE * 60_000) return memoria.datos;
  const clima = JSON.parse(await readFile(join(raiz, 'data', 'clima.json'), 'utf8'));
  const celdas = clima.celdas.map((c) => ({ id: c.id, lat: c.lat, lon: c.lon }));
  try {
    const lat = celdas.map((c) => c.lat).join(',');
    const lon = celdas.map((c) => c.lon).join(',');
    // The forecast model has no 0-7 cm layer: the three layers down to 9 cm are averaged by thickness.
    const [horario, diario] = await Promise.all([
      pedir(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=precipitation,soil_moisture_0_to_1cm,soil_moisture_1_to_3cm,soil_moisture_3_to_9cm&past_days=7&forecast_days=8&timezone=${TZ}`),
      pedir(`https://api.open-meteo.com/v1/forecast?latitude=${celdas[0].lat}&longitude=${celdas[0].lon}&daily=precipitation_sum,precipitation_probability_max&forecast_days=16&timezone=${TZ}`),
    ]);
    const lista = [horario].flat();
    const datos = {
      fuente: 'Open-Meteo Forecast API',
      en_vivo: true,
      consultado: new Date().toISOString(),
      horas: lista[0].hourly.time,
      celdas: lista.map((r, i) => ({
        id: celdas[i].id,
        lluvia: r.hourly.precipitation.map((v) => v ?? 0),
        humedad: r.hourly.time.map((_, k) => {
          const a = r.hourly.soil_moisture_0_to_1cm[k];
          const b = r.hourly.soil_moisture_1_to_3cm[k];
          const c = r.hourly.soil_moisture_3_to_9cm[k];
          if (a == null || b == null || c == null) return null;
          return Math.round(((a * 1 + b * 2 + c * 6) / 9) * 1000) / 1000;
        }),
      })),
      diario: diario.daily,
    };
    memoria = { cuando: Date.now(), datos };
    return datos;
  } catch (e) {
    if (memoria) return { ...memoria.datos, en_vivo: false, aviso: 'No se pudo actualizar el pronóstico. Se muestra la última consulta.' };
    // Last resort: the daily forecast saved during validation.
    const guardado = JSON.parse(await readFile(join(raiz, 'data', 'raw', 'pronostico-vivo-2026-11-25.json'), 'utf8'));
    return {
      fuente: 'Open-Meteo Forecast API (copia guardada)',
      en_vivo: false,
      aviso: `No se pudo consultar el pronóstico en vivo (${e.message}). Se muestra la copia guardada el 25 de noviembre de 2026.`,
      horas: null,
      celdas: null,
      diario: guardado.daily,
    };
  }
}
