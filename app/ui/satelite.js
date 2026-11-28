// Satellite background, the default one. It is a fixed picture kept in app/satelite/ (no tile server, no key):
// Sentinel-2 cloudless 2016 by EOX, CC BY 4.0. It is a mosaic of that year: it shows where things are,
// never the state of a road. That still comes from the traffic light colours drawn on top.
// scripts/10-satelite.mjs builds the files. If they cannot be loaded, the dark map stays.

// A wide, coarser picture underneath, and four sharper quarters over the working zone. Corners in degrees.
const PIEZAS = [
  { id: 'amplia', oeste: -62.79, sur: -33.64, este: -60.79, norte: -32.54 },
  { id: 'no', oeste: -62.15, sur: -33.09, este: -61.79, norte: -32.79 },
  { id: 'ne', oeste: -61.79, sur: -33.09, este: -61.43, norte: -32.79 },
  { id: 'so', oeste: -62.15, sur: -33.39, este: -61.79, norte: -33.09 },
  { id: 'se', oeste: -61.79, sur: -33.39, este: -61.43, norte: -33.09 },
];
const ruta = (p) => `satelite/${p.id}.jpg`;

const descargar = (p) => new Promise((ok, mal) => {
  const img = new Image();
  img.onload = ok;
  img.onerror = () => mal(new Error(`No se pudo cargar ${ruta(p)}`));
  img.src = ruta(p);
});

function crearCapas(map, tierra) {
  for (const p of PIEZAS) {
    map.addSource(`sat-${p.id}`, {
      type: 'image', url: ruta(p),
      coordinates: [[p.oeste, p.norte], [p.este, p.norte], [p.este, p.sur], [p.oeste, p.sur]],
    });
    // Under everything drawn by the app, slightly dimmed so the road colours stand out.
    map.addLayer({
      id: `sat-${p.id}`, type: 'raster', source: `sat-${p.id}`, layout: { visibility: 'none' },
      paint: { 'raster-fade-duration': 0, 'raster-brightness-max': 0.85, 'raster-saturation': -0.2 },
    }, 'agua');
  }
  // Dark casing under the earth roads: green on green fields would be lost without it.
  map.addLayer({
    id: 'tierra-borde-sat', type: 'line', source: 'tramos', filter: tierra,
    layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'none' },
    paint: {
      'line-color': '#050a12', 'line-opacity': 0.85,
      'line-width': ['interpolate', ['linear'], ['zoom'],
        9, ['match', ['get', 'cat'], 'tertiary', 3.4, 'unclassified', 2.8, 1.8],
        14, ['match', ['get', 'cat'], 'tertiary', 8, 'unclassified', 7, 4.6]],
    },
  }, 'tierra');
}

// Wires the "Mapa / Satélite" switch. It always starts on the satellite picture and the choice is not saved.
export function selectorFondo(caja, mapa, filtroTierra) {
  const botones = [...caja.querySelectorAll('[data-fondo]')];
  // The attribution the licence asks for lives with the other sources ("Fuentes"), shown only with the picture.
  const credito = document.querySelector('[data-credito-satelite]');
  const aviso = caja.querySelector('[data-aviso-satelite]');
  let quiere = 'satelite';
  let carga = null; // promise of the layers, once requested

  const marcar = (valor) => {
    for (const b of botones) b.setAttribute('aria-pressed', String(b.dataset.fondo === valor));
  };

  const aplicar = (satelite) => {
    const { map } = mapa;
    for (const id of [...PIEZAS.map((p) => `sat-${p.id}`), 'tierra-borde-sat']) map.setLayoutProperty(id, 'visibility', satelite ? 'visible' : 'none');
    // The picture already shows the waterways: the drawn ones step back.
    map.setPaintProperty('agua', 'line-opacity', satelite ? 0.55 : 0.75);
    credito.hidden = !satelite;
    document.body.classList.toggle('con-satelite', satelite);
  };

  async function elegir(valor) {
    quiere = valor;
    aviso.hidden = true;
    marcar(valor);
    if (valor === 'mapa' && !carga) return;
    caja.setAttribute('aria-busy', 'true');
    try {
      carga ??= mapa.lista.then(() => Promise.all(PIEZAS.map(descargar))).then(() => crearCapas(mapa.map, filtroTierra));
      await carga;
      aplicar(quiere === 'satelite'); // the last choice wins if the viewer clicked again while loading
    } catch (e) {
      console.warn(e);
      carga = null; // try again on the next click
      quiere = 'mapa';
      marcar('mapa');
      aviso.hidden = false;
    } finally {
      caja.removeAttribute('aria-busy');
    }
  }

  for (const b of botones) b.addEventListener('click', () => elegir(b.dataset.fondo));
  elegir(quiere); // the app does not wait for it: the picture appears when the map and the files are ready
}
