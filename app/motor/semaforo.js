// Traffic light engine. Pure functions, no dependencies: runs in Node (pipeline) and in the browser.
//
// Model: every earth segment is a bucket of "agua retenida" (mm). Rain of its weather cell fills it,
// and it loses half of its content every `vidaMedia` hours. The half-life depends on the road category,
// the water exposure of the segment and the soil moisture of the cell. Colours come from thresholds on
// that value, with hysteresis so a segment does not flicker.

export const VERDE = 0;
export const AMARILLO = 1;
export const ROJO = 2;
export const COLORES = ['verde', 'amarillo', 'rojo'];

export const esTierra = (clase) => clase === 'tierra' || clase === 'tierra_inferida' || clase === 'ripio';

// Per-segment constants: threshold multiplier and half-life in hours.
export function factores(t, P) {
  const cat = P.categoria[t.cat] ?? P.categoria.unclassified;
  const sup = t.clase === 'ripio' ? P.ripio : { firmeza: 1, secado: 1 };
  const agua = P.agua[t.agua] ?? P.agua.no;
  // Low ground proxy: the closer to a waterway, the slower the road dries.
  let cercania = 1;
  if (t.agua_dist_m !== null && t.agua_dist_m !== undefined) {
    cercania = 1 + P.distanciaAgua.extra * Math.exp(-t.agua_dist_m / P.distanciaAgua.escalaM);
  }
  return {
    firmeza: cat.firmeza * sup.firmeza * agua.firmeza,
    vidaMedia: P.vidaMediaBase * cat.secado * sup.secado * agua.secado * cercania,
  };
}

// Relative soil moisture of a cell, 0 (as dry as before the storm) to 1 (saturated).
export function humedadRelativa(humedad, base, saturacion) {
  if (saturacion <= base) return 0;
  return Math.max(0, Math.min(1, (humedad - base) / (saturacion - base)));
}

// Simulates one segment over a series of hours.
// lluvia: mm per hour of its cell. humRel: relative soil moisture per hour (0..1).
// Returns the colour and the retained water for every hour.
export function simular(t, lluvia, humRel, P, inicial = { retenida: 0, color: VERDE }) {
  const n = lluvia.length;
  const color = new Uint8Array(n);
  const retenida = new Float32Array(n);
  if (!esTierra(t.clase)) return { color, retenida, firmeza: 1, vidaMedia: 0 };

  const { firmeza, vidaMedia } = factores(t, P);
  const uA = P.umbralAmarillo * firmeza;
  const uR = P.umbralRojo * firmeza;
  const sR = P.salidaRojo * firmeza;
  const sA = P.salidaAmarillo * firmeza;

  let m = inicial.retenida;
  let estado = inicial.color;
  let enAmarillo = 0;
  let ultimaLluvia = -Infinity;
  for (let i = 0; i < n; i++) {
    const vida = vidaMedia * (1 + P.kHumedad * (humRel[i] ?? 0));
    m = m * 2 ** (-1 / vida) + (lluvia[i] ?? 0);
    if ((lluvia[i] ?? 0) >= P.lluviaMinima) ultimaLluvia = i;
    const llueve = i - ultimaLluvia < P.horasSinLluvia;

    if (estado === VERDE) {
      if (m >= uR) estado = ROJO;
      else if (m >= uA) estado = AMARILLO;
    } else if (estado === AMARILLO) {
      if (m >= uR) estado = ROJO;
      else if (m < sA && !llueve && enAmarillo >= P.minHorasAmarillo) estado = VERDE;
    } else if (m < sR && !llueve) {
      estado = AMARILLO;
    }
    enAmarillo = estado === AMARILLO ? enAmarillo + 1 : 0;
    color[i] = estado;
    retenida[i] = m;
  }
  return { color, retenida, firmeza, vidaMedia };
}

const suma = (serie, desde, hasta) => {
  let s = 0;
  for (let i = Math.max(0, desde); i <= hasta; i++) s += serie[i] ?? 0;
  return s;
};

const NOMBRE_CAT = {
  secondary: 'camino secundario', tertiary: 'camino terciario, de los mejor mantenidos',
  unclassified: 'camino rural común', service: 'acceso a campo', track: 'huella',
};
const NOMBRE_AGUA = { river: 'un río', stream: 'un arroyo', canal: 'un canal', drain: 'un desagüe', ditch: 'una zanja' };

// Everything the colour of a segment at hour i is based on, plus a sentence in Spanish.
export function explicar(t, i, sim, celda, P) {
  const r = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
  const es = (v, d = 1) => String(r(v, d)).replace('.', ','); // Spanish decimal comma for the sentence
  const base = {
    id: t.id, color: COLORES[sim.color[i]], clase: t.clase, categoria: t.cat, km: t.km,
    cruza_agua: Boolean(t.cruza), agua: t.agua, agua_tipo: t.agua_tipo ?? null, agua_obra: t.agua_obra ?? null,
    agua_dist_m: t.agua_dist_m ?? null,
    lluvia_24h_mm: r(suma(celda.lluvia, i - 23, i)), lluvia_72h_mm: r(suma(celda.lluvia, i - 71, i)),
    humedad_suelo: celda.humedad[i], humedad_antes: celda.hum_base, humedad_relativa: r(celda.humRel[i], 2),
  };
  if (!esTierra(t.clase)) {
    return { ...base, motivo: `Es ${t.clase === 'urbano' ? 'una calle de pueblo' : 'asfalto'}: no se corta por lluvia.` };
  }
  const uR = P.umbralRojo * sim.firmeza;
  const partes = [];
  partes.push(`Retiene ${es(sim.retenida[i])} mm de agua y se corta con ${es(uR)}.`);
  partes.push(`En las últimas 24 horas llovieron ${es(base.lluvia_24h_mm)} mm y en 72 horas, ${es(base.lluvia_72h_mm)} mm.`);
  let tipo = t.clase === 'ripio' ? 'Es de ripio' : `Es de tierra, ${NOMBRE_CAT[t.cat] ?? 'camino rural'}`;
  if (t.cruza) {
    const obra = t.agua_obra === 'puente' ? 'con puente' : t.agua_obra === 'alcantarilla' ? 'por alcantarilla' : 'sin puente';
    tipo += `, y cruza ${NOMBRE_AGUA[t.agua_tipo] ?? 'un curso de agua'} ${obra}`;
  } else if (t.agua === 'cerca') {
    tipo += `, a ${t.agua_dist_m} metros de un curso de agua`;
  }
  partes.push(`${tipo}.`);
  partes.push(`Humedad del suelo: ${es(celda.humedad[i], 3)} (antes del temporal, ${es(celda.hum_base, 3)}). Pierde la mitad del agua cada ${Math.round(sim.vidaMedia * (1 + P.kHumedad * celda.humRel[i]))} horas.`);
  return {
    ...base,
    agua_retenida_mm: r(sim.retenida[i]),
    umbral_corte_mm: r(uR),
    umbral_amarillo_mm: r(P.umbralAmarillo * sim.firmeza),
    umbral_reapertura_mm: r(P.salidaAmarillo * sim.firmeza),
    vida_media_h: r(sim.vidaMedia),
    motivo: partes.join(' '),
  };
}

// Hours until the segment is green again if it does not rain any more (null when already green).
export function horasParaVerde(t, i, sim, celda, P) {
  if (sim.color[i] === VERDE) return null;
  const objetivo = P.salidaAmarillo * sim.firmeza;
  const m = sim.retenida[i];
  if (m <= objetivo) return P.minHorasAmarillo;
  const vida = sim.vidaMedia * (1 + P.kHumedad * (celda.humRel[i] ?? 0));
  return Math.ceil(vida * Math.log2(m / objetivo));
}
