// Traffic light parameters. Final values after the step 4 calibration (docs/validacion-registro.md).
// The engine is fixed rules: the language model never computes a colour, it only reads them.

export const PARAMETROS = {
  // Millimetres of water held by the road surface ("agua retenida").
  umbralAmarillo: 15, // doubtful from here
  umbralRojo: 30, // cut from here (brief: about 30 mm in a day)
  salidaRojo: 17, // red goes back to yellow below this
  salidaAmarillo: 10, // yellow goes back to green below this

  // No reopening while it is still raining.
  horasSinLluvia: 6,
  lluviaMinima: 0.5, // mm per hour that counts as rain
  minHorasAmarillo: 3,

  // Hours for an unclassified earth road to lose half of the water it holds.
  vidaMediaBase: 5,
  // Wet soil dries slower: half-life x (1 + kHumedad x relative soil moisture of the cell, 0 to 1).
  kHumedad: 0.5,

  // firmeza multiplies the thresholds, secado multiplies the half-life.
  categoria: {
    secondary: { firmeza: 1.3, secado: 0.6 },
    tertiary: { firmeza: 1.3, secado: 0.6 },
    unclassified: { firmeza: 1, secado: 1 },
    service: { firmeza: 0.9, secado: 1.3 },
    track: { firmeza: 0.8, secado: 1.5 },
  },
  ripio: { firmeza: 1.6, secado: 0.5 },
  agua: {
    vado: { firmeza: 0.6, secado: 1.5 },
    alcantarilla: { firmeza: 0.8, secado: 1.2 },
    puente: { firmeza: 1, secado: 1 },
    cerca: { firmeza: 0.9, secado: 1 },
    no: { firmeza: 1, secado: 1 },
  },
  // Low ground proxy: half-life x (1 + extra x exp(-distance to the nearest waterway / escalaM)).
  distanciaAgua: { extra: 5, escalaM: 1500 },
};
