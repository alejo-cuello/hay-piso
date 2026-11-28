import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crearControl, uiFalsa, avanzarHasta } from './ayuda.mjs';
import { correrSemana } from '../app/motor/plan.js';
import { esTierra } from '../app/motor/semaforo.js';
import { GUION, respuestaCamionero } from '../app/ia/guion.js';
import { crearAcciones } from '../app/ia/acciones.js';
import { responderSinModelo, SUGERIDAS } from '../app/ia/respaldo.js';
import { tramoDudoso } from '../app/motor/consultas.js';

const LETRA = ['V', 'A', 'R'];

test('el motor del navegador repite data/estados.json', () => {
  const { mundo } = crearControl();
  const estados = JSON.parse(readFileSync(new URL('../data/estados.json', import.meta.url), 'utf8'));
  let comparados = 0;
  mundo.tramos.forEach((t, k) => {
    if (!esTierra(t.clase)) return;
    let s = '';
    for (let h = 0; h < mundo.n; h++) s += LETRA[mundo.colorMotor(mundo.real, k, h)];
    assert.equal(s, estados.tramos[t.id].c, `tramo ${t.id}`);
    comparados++;
  });
  assert.equal(comparados, Object.keys(estados.tramos).length);
});

test('asfalto y urbano quedan siempre en verde', () => {
  const { mundo } = crearControl();
  mundo.tramos.forEach((t, k) => {
    if (esTierra(t.clase)) return;
    for (const h of [0, 70, 79, 96, 191]) assert.equal(mundo.colorMotor(mundo.real, k, h), 0);
  });
});

test('una ruta nunca usa un tramo rojo ni un camino privado', () => {
  const { mundo } = crearControl();
  for (const h of [30, 62, 66, 100, 130, 180]) {
    for (const lote of mundo.lotes) {
      const r = mundo.ruta(mundo.real, lote, h);
      assert.equal(Boolean(r), mundo.tieneSalida(mundo.real, lote, h), `${lote.id} hora ${h}`);
      if (!r) continue;
      for (const k of r.tramos) {
        assert.notEqual(mundo.color(mundo.real, k, h), 2);
        if (k !== lote.k) assert.equal(mundo.tramos[k].privado, false);
      }
    }
  }
});

test('las cuentas cierran en cada hora y el plan baja el riesgo a menos de la mitad', () => {
  const { mundo } = crearControl();
  const total = mundo.lotes.reduce((s, l) => s + l.toneladas, 0);
  const sin = correrSemana(mundo, { conPlan: false });
  const con = correrSemana(mundo, { conPlan: true });
  for (const sem of [sin, con]) {
    for (const x of sem.historia) {
      assert.equal(x.cont.total, total);
      assert.ok(x.est.lotes.every((e) => e.campo >= 0 && e.bolsa >= 0 && e.viaje >= 0 && e.entregado >= 0));
    }
    const c = sem.historia[mundo.finLluvia].cont;
    assert.equal(c.aTiempo + c.bolsa + c.riesgo, total);
  }
  const fin = mundo.finLluvia;
  assert.ok(con.historia[fin].cont.riesgo <= sin.historia[fin].cont.riesgo / 2);
});

test('la respuesta del camionero cambia el color, queda en el historial y vale mientras el tramo siga dudoso', () => {
  const control = crearControl();
  control.aprobarPlan(true);
  avanzarHasta(control, 65);
  const { mundo } = control;
  const d = tramoDudoso(mundo, control.estado, control.h);
  assert.ok(d, 'hay un tramo amarillo en la ruta de un camión');
  assert.equal(mundo.color(mundo.real, d.k, 65), 1);
  const ui = uiFalsa();
  const r = respuestaCamionero(control, ui, d.k, d, false);
  assert.equal(mundo.color(mundo.real, d.k, 65), 2);
  assert.equal(mundo.color(mundo.real, d.k, 64), 1, 'no cambia el pasado');
  assert.equal(mundo.explicar(d.k, 65).historial.length, 1);
  assert.match(r.texto, /no se pasa/);
  assert.ok(ui.chats.mensajes.some((m) => m.chat === 'camionero' && m.de === 'ellos'));
});

test('cada momento se dispara en su hora y dice siempre lo mismo', () => {
  const correr = () => {
    const control = crearControl();
    const ui = uiFalsa();
    const textos = {};
    avanzarHasta(control, control.mundo.n - 1, (m) => {
      const g = GUION[m.id](control);
      g.acciones?.(ui);
      textos[m.id] = { h: control.h, texto: g.texto };
      if (g.decision) {
        const r = g.decision.alResolver(g.decision.porDefecto, ui);
        textos[`${m.id}_respuesta`] = { h: control.h, texto: r.texto };
      }
      if (m.id === 'camionero') {
        const llamada = ui.llamadas.find((x) => x.nombre === 'preguntarCamionero');
        if (llamada) textos.camionero_respuesta = { h: control.h, texto: respuestaCamionero(control, ui, llamada.args[0], llamada.args[1], false).texto };
      }
    });
    return { textos, ui, control };
  };
  const a = correr();
  const b = correr();
  assert.deepEqual(a.textos, b.textos);
  const horas = Object.fromEntries(a.control.momentos.filter((m) => m.h !== null).map((m) => [m.id, m.h]));
  for (const [id, h] of Object.entries(horas)) {
    assert.equal(a.textos[id].h, h, id);
    assert.doesNotMatch(a.textos[id].texto, /undefined|NaN|null|Infinity/, id);
  }
  assert.match(a.textos.alerta.texto, /87 mm/);
  assert.match(a.textos.corte.texto, /ruta alternativa/);
  assert.match(a.textos.camionero.texto, /le pregunto al camionero/);
  assert.match(a.textos.balance.texto, /5\.790 en riesgo/);
  assert.ok(a.ui.chats.mensajes.some((m) => m.chat === 'productor' && /embolsar/.test(m.texto)));
  for (const [id, x] of Object.entries(a.textos)) console.log(`\n[${id} @ ${a.control.mundo.horas[x.h]}]\n${x.texto}`);
});

test('las cinco frases producen la acción esperada sin modelo', () => {
  const esperadas = ['enfocar', 'enfocar', 'explicar_tramo', 'avisar', 'otra_ruta'];
  for (const hora of [34, 63]) {
    const control = crearControl();
    control.aprobarPlan(true);
    avanzarHasta(control, hora);
    const ui = uiFalsa();
    const acciones = crearAcciones(control, ui);
    SUGERIDAS.forEach((frase, i) => {
      const r = responderSinModelo(control, frase);
      assert.equal(r.acciones[0]?.nombre, esperadas[i], `${frase} (hora ${hora})`);
      const res = r.acciones.map((x) => acciones.ejecutar(x.nombre, x.args));
      console.log(`[hora ${hora}] ${frase}\n   -> ${r.acciones.map((x) => `${x.nombre}(${JSON.stringify(x.args)})`).join(', ')}\n   ${(r.texto ?? '').replace(/\n+/g, ' ')} ${res.map((x) => x.texto ?? (x.datos ? x.datos.motivo : '')).join(' ')}`);
      if (hora === 63 || i !== 2) assert.ok(res.every((x) => x.ok), `${frase}: ${res.map((x) => x.texto).join(' | ')}`);
    });
    // Pérez: lot and tonnes are read from the phrase.
    const perez = responderSinModelo(control, SUGERIDAS[1]);
    assert.equal(perez.acciones[0].args.id, 'L01');
    assert.ok(ui.chats.mensajes.some((m) => m.chat === 'camionero'));
  }
});
