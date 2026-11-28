// Runs the traffic light over the 192 hours and measures the nine approval conditions of step 4.
import { simular, humedadRelativa, esTierra, VERDE, AMARILLO, ROJO } from '../../app/motor/semaforo.js';

export const H = { antesLluvia: 58, picoDesde: 72, picoHasta: 84, finLluvia: 96, fin: 191 };

export function prepararCeldas(clima) {
  return clima.celdas.map((c) => ({
    ...c,
    humRel: c.humedad.map((h) => humedadRelativa(h, c.hum_base, c.hum_sat)),
  }));
}

export function correr(tramos, celdas, P) {
  return tramos.map((t) => {
    const c = celdas[t.celda];
    return simular(t, c.lluvia, c.humRel, P);
  });
}

export function evaluar(tramos, sims, n = 192) {
  const tierra = [];
  tramos.forEach((t, k) => esTierra(t.clase) && tierra.push(k));
  const kmT = tierra.reduce((s, k) => s + tramos[k].km, 0);

  // Kilometres per colour for every hour.
  const tabla = [];
  for (let i = 0; i < n; i++) {
    const km = [0, 0, 0];
    for (const k of tierra) km[sims[k].color[i]] += tramos[k].km;
    tabla.push(km.map((v) => (v / kmT) * 100));
  }

  let primerRojo = -1;
  for (let i = 0; i < n && primerRojo < 0; i++) if (tabla[i][ROJO] > 0) primerRojo = i;
  const maxRojo = Math.max(...tabla.map((f) => f[ROJO]));
  const horaPico = tabla.findIndex((f) => f[ROJO] === maxRojo);

  // Reopening per segment, counted from the end of the rain.
  const grupos = { verde: [0, 0, 0], sinRojo: [0, 0, 0] };
  let kmCortado = 0;
  let kmSinReabrir = 0;
  let tramosSinReabrir = 0;
  let maxCambios = 0;
  let vuelvenARojo = 0;
  let amarilloCorto = 0;
  let noVerdeAntes = 0;
  let noTierraNoVerde = 0;
  tramos.forEach((t, k) => {
    const c = sims[k].color;
    if (!esTierra(t.clase)) {
      if (c.some((v) => v !== VERDE)) noTierraNoVerde++;
      return;
    }
    let cambios = 0;
    let ultimoRojo = -1;
    let ultimoNoVerde = -1;
    let racha = 0; // yellow hours since the last red
    let vieneDeRojo = false;
    for (let i = 0; i < n; i++) {
      if (i > 0 && c[i] !== c[i - 1]) {
        cambios++;
        if (c[i] === ROJO && i > H.finLluvia) vuelvenARojo++;
        if (c[i] === VERDE && vieneDeRojo && racha < 3) amarilloCorto++;
        if (c[i] === VERDE) vieneDeRojo = false;
      }
      if (c[i] === ROJO) {
        ultimoRojo = i;
        vieneDeRojo = true;
        racha = 0;
      } else if (c[i] === AMARILLO) racha++;
      if (c[i] !== VERDE) ultimoNoVerde = i;
      if (i <= H.antesLluvia && c[i] !== VERDE) noVerdeAntes++;
    }
    maxCambios = Math.max(maxCambios, cambios);
    if (ultimoRojo < 0) return;
    kmCortado += t.km;
    const g = (ultimo) => {
      if (ultimo === n - 1) return 2;
      const h = ultimo + 1 - H.finLluvia;
      return h < 24 ? 0 : h <= 72 ? 1 : 2;
    };
    grupos.verde[g(ultimoNoVerde)] += t.km;
    grupos.sinRojo[g(ultimoRojo)] += t.km;
    if (c[n - 1] !== VERDE) {
      kmSinReabrir += t.km;
      tramosSinReabrir++;
    }
  });

  const pct = (a) => a.map((v) => (v / kmCortado) * 100);
  const reapertura = tabla.slice(H.finLluvia, n).map((f) => f[AMARILLO]);
  const m = {
    kmTierra: kmT,
    tabla,
    noVerdeAntes,
    noTierraNoVerde,
    rojoMinEnPico: Math.min(...tabla.slice(H.picoDesde, H.picoHasta + 1).map((f) => f[ROJO])),
    primerRojo,
    horaPico,
    maxRojo,
    pctCortado: (kmCortado / kmT) * 100,
    reabreVerde: pct(grupos.verde),
    reabreSinRojo: pct(grupos.sinRojo),
    pctSinReabrir: (kmSinReabrir / kmT) * 100,
    tramosSinReabrir,
    vuelvenARojo,
    maxCambios,
    amarilloCorto,
    amarilloMin: Math.min(...reapertura),
    amarilloMax: Math.max(...reapertura),
  };
  const OBJ = [36, 41, 23];
  m.ok = {
    c1: noVerdeAntes === 0,
    c2: noTierraNoVerde === 0,
    c3: m.rojoMinEnPico >= 70,
    c4: primerRojo >= 0 && horaPico - primerRojo >= 6,
    c5: m.reabreVerde.every((v, i) => Math.abs(v - OBJ[i]) <= 15),
    c6: tramosSinReabrir >= 1 && m.pctSinReabrir <= 25,
    c7: vuelvenARojo === 0 && maxCambios <= 4,
    c8: amarilloCorto === 0 && m.amarilloMin >= 5 && m.amarilloMax <= 40,
  };
  m.todas = Object.values(m.ok).every(Boolean);
  // Distance to the survey split, used to rank candidates during calibration.
  m.error = m.reabreVerde.reduce((s, v, i) => s + Math.abs(v - OBJ[i]), 0);
  return m;
}
