// Surface classification from guia-validacion.md section 3.1.

export const EXCLUIDAS = new Set([
  'footway', 'path', 'cycleway', 'pedestrian', 'steps', 'raceway', 'construction', 'proposed',
]);

const TIERRA = new Set(['unpaved', 'dirt', 'earth', 'ground', 'mud', 'sand', 'grass']);
const ASFALTO = new Set(['asphalt', 'paved', 'concrete', 'paving_stones', 'sett']);
const RIPIO = new Set(['gravel', 'compacted', 'fine_gravel', 'pebblestone']);
const URBANO = new Set(['residential', 'living_street']);
const INFIERE_TIERRA = new Set(['unclassified', 'tertiary', 'service', 'track']);
const INFIERE_ASFALTO = new Set([
  'motorway', 'trunk', 'primary', 'secondary',
  'motorway_link', 'trunk_link', 'primary_link', 'secondary_link',
]);

export const CLASES = ['tierra', 'tierra_inferida', 'asfalto', 'asfalto_inferido', 'ripio', 'urbano'];

// Town streets are classified first: they never enter the rural traffic light.
export function clasificar(tags) {
  const hw = tags.highway;
  const s = tags.surface;
  if (URBANO.has(hw)) return 'urbano';
  if (s) {
    if (TIERRA.has(s)) return 'tierra';
    if (ASFALTO.has(s)) return 'asfalto';
    if (RIPIO.has(s)) return 'ripio';
  }
  if (INFIERE_TIERRA.has(hw)) return 'tierra_inferida';
  if (INFIERE_ASFALTO.has(hw)) return 'asfalto_inferido';
  // Anything left (one busway without surface in the zone) follows the reference count: inferred earth.
  return 'tierra_inferida';
}

export const esCirculable = (tags) => tags.highway && !EXCLUIDAS.has(tags.highway);

// Earth-like classes are the ones the traffic light evaluates.
export const esTierra = (clase) => clase === 'tierra' || clase === 'tierra_inferida' || clase === 'ripio';
