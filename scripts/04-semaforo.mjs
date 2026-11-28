// Step 4. Traffic light: colour per earth segment per hour, table per hour, and the nine conditions.
import { writeFileSync } from 'node:fs';
import { ruta, leerJson, escribirJson, leerTramos } from './lib/io.mjs';
import { redondear } from './lib/geo.mjs';
import { prepararCeldas, correr, evaluar, H } from './lib/evaluar.mjs';
import { explicar, esTierra, COLORES } from '../app/motor/semaforo.js';
import { PARAMETROS as P } from '../app/motor/parametros.js';

const clima = leerJson('data/clima.json');
const celdas = prepararCeldas(clima);
const tramos = leerTramos().map((f) => f.properties);
const sims = correr(tramos, celdas, P);
const m = evaluar(tramos, sims);
const r1 = (v) => redondear(v, 1);
const hora = (i) => clima.horas[i].replace('2025-', '').replace('T', ' ');

// ---- Outputs
// Colours as one character per hour (V, A, R). The values behind each colour come from `explicar`,
// which needs only this file's `retenida` series, the segment and its weather cell.
const LETRA = ['V', 'A', 'R'];
const estados = {
  descripcion: 'Per earth segment: colour per hour (192 characters, V/A/R), retained water per hour (mm), threshold multiplier and half-life. Asphalt and town streets are always green and are not listed.',
  horas: clima.horas,
  parametros: P,
  tramos: {},
};
tramos.forEach((t, k) => {
  if (!esTierra(t.clase)) return;
  const s = sims[k];
  estados.tramos[t.id] = {
    c: Array.from(s.color, (v) => LETRA[v]).join(''),
    r: Array.from(s.retenida, (v) => Math.round(v * 10) / 10),
    f: redondear(s.firmeza, 3),
    vm: redondear(s.vidaMedia, 1),
  };
});
escribirJson('data/estados.json', estados);

const filas = ['hora,verde_pct,amarillo_pct,rojo_pct', ...m.tabla.map((f, i) => `${clima.horas[i]},${f.map((v) => v.toFixed(1)).join(',')}`)];
writeFileSync(ruta('data/semaforo-por-hora.csv'), filas.join('\n') + '\n');

// ---- Report
console.log('Porcentaje de km de tierra por color (cada 6 horas):');
console.table(
  m.tabla.map((f, i) => ({ hora: hora(i), verde: r1(f[0]), amarillo: r1(f[1]), rojo: r1(f[2]) })).filter((_, i) => i >= 54 && i % 6 === 0),
);
const linea = (ok, txt) => console.log(`[${ok ? 'OK' : 'FALLA'}] ${txt}`);
linea(m.ok.c1, `1. antes de la lluvia todo verde: ${m.noVerdeAntes} tramos-hora fuera de verde hasta ${hora(H.antesLluvia)}`);
linea(m.ok.c2, `2. asfalto y urbano siempre verde: ${m.noTierraNoVerde} tramos fuera de verde`);
linea(m.ok.c3, `3. rojo en el pico (31/08 00:00 a 12:00): minimo ${r1(m.rojoMinEnPico)}% (pide 70%)`);
linea(m.ok.c4, `4. corte progresivo: primer rojo ${hora(m.primerRojo)}, pico ${hora(m.horaPico)} con ${r1(m.maxRojo)}%: ${m.horaPico - m.primerRojo} horas (pide 6)`);
linea(m.ok.c5, `5. reapertura a verde <24h / 24-72h / >72h: ${m.reabreVerde.map(r1).join(' / ')} (objetivo 36 / 41 / 23, +-15) sobre el ${r1(m.pctCortado)}% que se corto`);
console.log(`       lectura alternativa (deja de estar rojo): ${m.reabreSinRojo.map(r1).join(' / ')}`);
linea(m.ok.c6, `6. fin de semana: ${m.tramosSinReabrir} tramos sin reabrir, ${r1(m.pctSinReabrir)}% de los km de tierra (pide al menos 1 y hasta 25%)`);
linea(m.ok.c7, `7. estable: ${m.vuelvenARojo} vuelven a rojo despues del 01/09 00:00, maximo ${m.maxCambios} cambios de color (pide 0 y hasta 4)`);
linea(m.ok.c8, `8. amarillo: ${m.amarilloCorto} pasos de rojo a verde con menos de 3 horas en amarillo; durante la reapertura entre ${r1(m.amarilloMin)}% y ${r1(m.amarilloMax)}% (pide 5% a 40%)`);

// Condition 9: the function explains any segment at any hour.
const campos = ['lluvia_24h_mm', 'lluvia_72h_mm', 'humedad_suelo', 'clase', 'cruza_agua', 'motivo'];
let faltan = 0;
for (let k = 0; k < tramos.length; k += 97) {
  for (const i of [0, 70, 100, 150, 191]) {
    const e = explicar(tramos[k], i, sims[k], celdas[tramos[k].celda], P);
    if (campos.some((c) => e[c] === undefined || e[c] === null)) faltan++;
  }
}
linea(faltan === 0, `9. se puede explicar: ${faltan} consultas sin lluvia acumulada, humedad, clase o cruce de agua`);
const k = tramos.findIndex((t) => t.agua === 'vado' && t.km > 1);
console.log('   ejemplo:', JSON.stringify(explicar(tramos[k], 110, sims[k], celdas[tramos[k].celda], P), null, 1).slice(0, 1400));
console.log(m.todas && faltan === 0 ? 'PASO 4 APROBADO' : 'PASO 4 SIN APROBAR');
console.log('colores finales:', COLORES.map((c, i) => `${c} ${r1(m.tabla[H.fin][i])}%`).join(' | '));
