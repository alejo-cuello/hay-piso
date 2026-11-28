// "Hoy" mode: the forecast window, computed over an invented rain so that cuts and reopenings happen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearControl } from './ayuda.mjs';
import { Pronostico } from '../app/motor/pronostico.js';
import { simular, esTierra } from '../app/motor/semaforo.js';

const { mundo } = crearControl();

// 7 past days and 8 forecast days, as /api/hoy answers. It is 14:00 of today; it rains hard on day +3.
const AHORA = 7 * 24 + 14;
const LLUVIA_DESDE = 10 * 24 + 2;
function crear() {
  const horas = Array.from({ length: 15 * 24 }, (_, h) => {
    const f = new Date(Date.UTC(2026, 10, 21, h));
    return f.toISOString().slice(0, 16);
  });
  const lluvia = horas.map((_, h) => (h >= LLUVIA_DESDE && h < LLUVIA_DESDE + 10 ? 9 : 0));
  const datos = { horas, celdas: mundo.celdas.map((c) => ({ id: c.id, lluvia, humedad: horas.map(() => c.hum_base) })) };
  const humRel = mundo.celdas.map(() => horas.map(() => 0));
  const sims = mundo.tramos.map((t) => simular(t, lluvia, humRel[t.celda], mundo.P));
  return new Pronostico(mundo, datos, sims, humRel, AHORA);
}
const p = crear();

test('la ventana va de ahora al final del séptimo día después de hoy', () => {
  assert.equal(p.dias.length, 8);
  assert.equal(p.dias[0].fecha, '2026-11-28');
  assert.equal(p.dias[7].fecha, '2026-12-05');
  assert.equal(p.dias[0].desde, AHORA, 'hoy empieza en la hora actual');
  assert.equal(p.dias[1].desde, 8 * 24);
  assert.equal(p.ultima, 15 * 24 - 1);
  assert.equal(p.dias[3].lluvia_mm, 90);
  assert.deepEqual(p.momentoDeHora(0), { dia: 0, hora: AHORA }, 'el pasado no se elige');
  assert.deepEqual(p.momentoDeHora(1e6), { dia: 7, hora: p.ultima });
});

test('un día muestra el peor estado de cada tramo en sus horas', () => {
  for (const dia of [0, 3, 4, 7]) {
    const c = p.colores({ dia, hora: null });
    const d = p.dias[dia];
    mundo.tramos.forEach((_, k) => {
      let peor = 0;
      for (let h = d.desde; h <= d.hasta; h++) peor = Math.max(peor, p.sims[k].color[h]);
      assert.equal(c[k], peor);
    });
  }
  assert.ok(p.porcentajes({ dia: 0, hora: null }).verde > 99.9, 'sin lluvia todo está verde');
  assert.ok(p.porcentajes({ dia: 3, hora: null }).rojo > 50, 'el día de la lluvia hay cortes');
});

test('una hora puntual muestra el estado de esa hora', () => {
  const hora = LLUVIA_DESDE + 9;
  const c = p.colores(p.momentoDeHora(hora));
  mundo.tramos.forEach((_, k) => assert.equal(c[k], p.sims[k].color[hora]));
});

test('los lotes sin salida se revisan hora por hora y su ruta nunca usa un tramo rojo', () => {
  assert.equal(p.lotesSinSalida({ dia: 0, hora: null }).length, 0);
  assert.ok(p.lotesSinSalida({ dia: 3, hora: null }).length > 0);
  for (const hora of [AHORA, LLUVIA_DESDE + 5, LLUVIA_DESDE + 30, p.ultima]) {
    for (const lote of mundo.lotes) {
      const r = p.ruta(lote, hora);
      assert.equal(Boolean(r), p.tieneSalida(lote, hora), `${lote.id} hora ${hora}`);
      for (const k of r?.tramos ?? []) assert.notEqual(p.sims[k].color[hora], 2);
    }
  }
});

test('la ficha anuncia el corte y la reapertura previstos', () => {
  const k = mundo.tramos.findIndex((t, i) => esTierra(t.clase) && p.sims[i].color[LLUVIA_DESDE + 9] === 2);
  const antes = p.cambiosTramo(k, AHORA);
  assert.equal(p.sims[k].color[antes.corte], 2);
  assert.notEqual(p.sims[k].color[antes.corte - 1], 2);
  const cortado = p.cambiosTramo(k, antes.corte);
  assert.equal(cortado.corte, null);
  if (cortado.pasa !== null) assert.notEqual(p.sims[k].color[cortado.pasa], 2);
  const ref = p.horaDeReferencia(k, { dia: 3, hora: null });
  assert.equal(p.sims[k].color[ref], 2);
  assert.match(p.explicar(k, ref).motivo, /Retiene/);
  assert.equal(p.nombreHora(AHORA), 'hoy a las 14:00');
});
