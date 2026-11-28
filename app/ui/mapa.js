// Map: earth roads in traffic light colours, paved roads and town streets in their own style, waterways,
// route numbers, lots, depot, routes and trucks. No tile server: everything comes from the project's files.
import { geometriaRuta } from '../motor/ruteo.js';
import { esTierra } from '../motor/semaforo.js';

/* global maplibregl */

export const COLOR = { verde: '#35c98b', amarillo: '#f6c443', rojo: '#f0506e', agua: '#2c6f9f', fondo: '#0c1422', asfalto: '#dfe6f1', calle: '#55637d' };
// The app opens on this: the depot's town and what is within this many kilometres.
const RADIO_INICIAL_KM = 5;
const ARTEAGA = { lon: -61.7922, lat: -33.08992 }; // town centre, as in data/localidades.json
const KM_POR_GRADO = 111.32;
const vacio = () => ({ type: 'FeatureCollection', features: [] });
const linea = (coords, props = {}) => ({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: coords } });
const ASFALTO = ['in', ['get', 'clase'], ['literal', ['asfalto', 'asfalto_inferido']]];
export const TIERRA = ['in', ['get', 'clase'], ['literal', ['tierra', 'tierra_inferida', 'ripio']]];
const CAMION_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 6h11v9H2zM14 9h4l3 3.2V15h-7zM6 19a2 2 0 100-4 2 2 0 000 4zm11 0a2 2 0 100-4 2 2 0 000 4z"/></svg>';

// Ear of grain: marks the lots (the producers' fields) on the map.
const COSECHA_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22v-9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M12 2.500c1.700 1.700 1.700 4.300 0 6-1.700-1.700-1.700-4.300 0-6zM11.400 12.600c-2.300.3-4-.7-4.900-2.900 2.300-.4 4 .5 4.900 2.900zm1.200 0c2.300.3 4-.7 4.900-2.900-2.300-.4-4 .5-4.900 2.900zM11.400 17c-2.300.3-4-.7-4.900-2.900 2.300-.4 4 .5 4.900 2.900zm1.200 0c2.300.3 4-.7 4.900-2.900-2.300-.4-4 .5-4.900 2.900z"/></svg>';

// "RP15" -> "RP 15", "RP8-S" -> "RP 8-S", "RPS101" -> "RPS 101"
export const etiquetaRuta = (ref) => ref.replace(/^([A-Z]+)(\d)/, '$1 $2');

export class Mapa {
  constructor(contenedor, control) {
    this.control = control;
    this.mundo = control.mundo;
    this.previos = null;
    this.marcas = new Map();
    this.camionesMarca = new Map();
    this.geoViajes = new Map();
    const a = this.mundo.acopio;
    this.limites = [[a.lon - 0.36, a.lat - 0.29], [a.lon + 0.36, a.lat + 0.29]];
    const dLat = RADIO_INICIAL_KM / KM_POR_GRADO;
    const dLon = dLat / Math.cos((ARTEAGA.lat * Math.PI) / 180);
    this.inicio = [[ARTEAGA.lon - dLon, ARTEAGA.lat - dLat], [ARTEAGA.lon + dLon, ARTEAGA.lat + dLat]];
    this.map = new maplibregl.Map({
      container: contenedor,
      style: { version: 8, sources: {}, layers: [{ id: 'fondo', type: 'background', paint: { 'background-color': COLOR.fondo } }] },
      bounds: this.inicio,
      fitBoundsOptions: { padding: 24 },
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      maxZoom: 15,
      minZoom: 8,
    });
    this.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    // The app does not wait for the map: until it loads, drawing calls are skipped and the last colours kept.
    this.cargado = false;
    this.lista = new Promise((ok) => this.map.on('load', () => {
      this.#capas();
      this.cargado = true;
      if (this.pendientes) this.pintar(this.pendientes);
      ok();
    }));
  }

  #capas() {
    const m = this.map;
    const g = this.control.geojson;
    const zoom = (z9, z14) => ['interpolate', ['linear'], ['zoom'], 9, z9, 14, z14];

    m.addSource('agua', { type: 'geojson', data: g.agua });
    m.addLayer({
      id: 'agua', type: 'line', source: 'agua',
      paint: { 'line-color': COLOR.agua, 'line-opacity': 0.75, 'line-width': zoom(['match', ['get', 'tipo'], 'river', 2.2, 'stream', 1.2, 0.7], ['match', ['get', 'tipo'], 'river', 7, 'stream', 3.5, 2]) },
    });

    m.addSource('tramos', { type: 'geojson', data: g.tramos });
    // Town streets: a quiet grey grid, so the towns read as built-up areas.
    m.addLayer({
      id: 'calles', type: 'line', source: 'tramos', filter: ['==', ['get', 'clase'], 'urbano'],
      layout: { 'line-cap': 'round' },
      paint: { 'line-color': COLOR.calle, 'line-width': zoom(0.6, 2.6), 'line-opacity': 0.9 },
    });
    // Earth roads: the traffic light. They are the only ones that change colour.
    m.addLayer({
      id: 'tierra', type: 'line', source: 'tramos', filter: TIERRA,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['case', ['==', ['feature-state', 'c'], 2], COLOR.rojo, ['==', ['feature-state', 'c'], 1], COLOR.amarillo, COLOR.verde],
        'line-width': zoom(['match', ['get', 'cat'], 'tertiary', 1.6, 'unclassified', 1.2, 0.6], ['match', ['get', 'cat'], 'tertiary', 5, 'unclassified', 4, 2.2]),
        'line-opacity': ['case', ['boolean', ['get', 'privado'], false], 0.5, 0.95],
      },
    });
    // Paved roads: light, with a dark casing, like a road on a printed map. They are always passable.
    m.addLayer({
      id: 'asfalto-borde', type: 'line', source: 'tramos', filter: ASFALTO,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#060b14', 'line-width': zoom(4.4, 10) },
    });
    m.addLayer({
      id: 'asfalto', type: 'line', source: 'tramos', filter: ASFALTO,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': COLOR.asfalto, 'line-width': zoom(2.2, 6.5) },
    });
    m.addLayer({
      id: 'asfalto-eje', type: 'line', source: 'tramos', filter: ASFALTO, minzoom: 11,
      paint: { 'line-color': '#7a879b', 'line-width': 1, 'line-dasharray': [4, 4] },
    });
    // Wide invisible layer so thin roads are easy to click.
    m.addLayer({ id: 'tramos-clic', type: 'line', source: 'tramos', paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 14 } });

    for (const id of ['viajes', 'ruta', 'ruta-habitual', 'tramo-sel']) m.addSource(id, { type: 'geojson', data: vacio() });
    // The usual route of a lot, drawn only next to its alternative: thin and dashed, "the way that is cut".
    m.addLayer({ id: 'ruta-habitual-borde', type: 'line', source: 'ruta-habitual', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#0b1220', 'line-width': 7, 'line-opacity': 0.85 } });
    m.addLayer({ id: 'ruta-habitual', type: 'line', source: 'ruta-habitual', paint: { 'line-color': '#ffffff', 'line-width': 3, 'line-dasharray': [1.2, 1.6], 'line-opacity': 0.9 } });
    m.addLayer({ id: 'viajes', type: 'line', source: 'viajes', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-opacity': 0.6, 'line-width': 1.8, 'line-dasharray': [1, 2.2] } });
    m.addLayer({ id: 'ruta-borde', type: 'line', source: 'ruta', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0b1220', 'line-width': 11, 'line-opacity': 0.9 } });
    m.addLayer({ id: 'ruta', type: 'line', source: 'ruta', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#7cc4ff', 'line-width': 5.5 } });
    m.addLayer({ id: 'tramo-sel-halo', type: 'line', source: 'tramo-sel', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 13, 'line-opacity': 0.9 } });
    m.addLayer({ id: 'tramo-sel', type: 'line', source: 'tramo-sel', layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 7 } });

    const elegir = (e) => {
      const fs = m.queryRenderedFeatures([[e.point.x - 7, e.point.y - 7], [e.point.x + 7, e.point.y + 7]], { layers: ['tramos-clic'] });
      // Earth roads first: they are the ones with something to explain.
      return fs.find((x) => esTierra(x.properties.clase)) ?? fs[0] ?? null;
    };
    m.on('click', (e) => {
      const f = elegir(e);
      if (!f) return this.control.seleccionar(null);
      this.control.seleccionar({ tipo: 'tramo', k: f.id, deUsuario: true });
    });

    // Hover hint: the water count of the road under the pointer, and the invitation to click.
    this.pista = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'pista', offset: 14, maxWidth: '260px' });
    m.on('mousemove', (e) => {
      // With only the daily forecast there is no state to hint at.
      const f = this.control.hoy && !this.control.hoy.pronostico ? null : elegir(e);
      m.getCanvas().style.cursor = f ? 'pointer' : '';
      if (!f) return this.pista.remove();
      this.pista.setLngLat(e.lngLat).setHTML(this.textoPista(f.id)).addTo(m);
    });
    m.on('mouseout', () => this.pista.remove());

    this.#marcadores();
  }

  textoPista(k) {
    const t = this.mundo.tramos[k];
    const ruta = t.ref ? `<b>${etiquetaRuta(t.ref)}</b> · ` : '';
    if (!esTierra(t.clase)) return `${ruta}${t.clase === 'urbano' ? 'Calle de pueblo' : 'Asfalto'}: siempre se pasa`;
    const p = this.control.hoy?.pronostico;
    const e = p ? p.explicar(k, p.horaDeReferencia(k, this.momentoHoy())) : this.mundo.explicar(k, this.control.h);
    return `${ruta}<span class="punto ${e.color}"></span>Retiene <b>${String(e.agua_retenida_mm).replace('.', ',')} mm</b> · se corta con ${String(e.umbral_corte_mm).replace('.', ',')}<small>Tocá para ver el análisis</small>`;
  }

  #marcadores() {
    const html = (clase, contenido) => {
      const el = document.createElement('div');
      el.className = clase;
      el.innerHTML = contenido;
      return el;
    };
    for (const l of this.control.geojson.localidades) {
      new maplibregl.Marker({ element: html(`pueblo pueblo-${l.tipo}${l.km < 1 ? ' pueblo-sede' : ''}`, l.nombre), anchor: 'top' }).setLngLat([l.lon, l.lat]).addTo(this.map);
    }

    // Route numbers: up to two shields per route, on its longest segments, at least 14 km apart.
    const porRuta = new Map();
    this.mundo.tramos.forEach((t, k) => {
      if (!t.ref || t.clase === 'urbano' || t.km < 1.2) return;
      if (!porRuta.has(t.ref)) porRuta.set(t.ref, []);
      porRuta.get(t.ref).push(k);
    });
    for (const [ref, ks] of porRuta) {
      ks.sort((x, y) => this.mundo.tramos[y].km - this.mundo.tramos[x].km);
      const puestos = [];
      for (const k of ks) {
        if (puestos.length >= 2) break;
        const geo = this.mundo.geometrias[k];
        const p = geo[Math.floor(geo.length / 2)];
        if (puestos.some((q) => Math.hypot((q[0] - p[0]) * 93, (q[1] - p[1]) * 111) < 14)) continue;
        puestos.push(p);
        const asfalto = !esTierra(this.mundo.tramos[k].clase);
        new maplibregl.Marker({ element: html(`ruta-num${asfalto ? ' ruta-asfalto' : ''}`, etiquetaRuta(ref)), anchor: 'center' }).setLngLat(p).addTo(this.map);
      }
    }

    const a = this.mundo.acopio;
    new maplibregl.Marker({ element: html('acopio', '<span>Acopio</span>'), anchor: 'bottom' }).setLngLat([a.lon, a.lat]).addTo(this.map);
    for (const l of this.mundo.lotes) {
      const el = html('lote', `<span class="lote-icono">${COSECHA_SVG}</span><span class="lote-datos"><b>${l.productor}</b><i><u></u></i><small></small></span>`);
      el.title = `Lote de ${l.productor} · ${l.cultivo}`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.control.seleccionar({ tipo: 'lote', id: l.id });
        this.enfocarLote(l.id);
      });
      new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([l.lon, l.lat]).addTo(this.map);
      this.marcas.set(l.id, el);
    }
    for (const c of this.mundo.flota) {
      const el = html('camion', `${CAMION_SVG}<b>${c.numero}</b>`);
      el.title = `Camión ${c.numero} · ${c.chofer}`;
      this.camionesMarca.set(c.id, { marca: new maplibregl.Marker({ element: el, anchor: 'center' }), el, visible: false });
    }
  }

  // ---- Colours
  pintar(colores) {
    if (!this.cargado) {
      this.pendientes = colores;
      return;
    }
    const m = this.map;
    const n = colores.length;
    for (let k = 0; k < n; k++) {
      if (this.previos && this.previos[k] === colores[k]) continue;
      if (!this.previos && colores[k] === 0) continue;
      m.setFeatureState({ source: 'tramos', id: k }, { c: colores[k] });
    }
    this.previos = Uint8Array.from(colores);
    if (this.seleccionK !== undefined) this.#resaltarTramo(this.seleccionK);
  }

  // Lot markers: tonnes left and whether the lot has a way out.
  lotes(estado, h) {
    if (!this.cargado) return;
    this.mundo.lotes.forEach((l, i) => {
      const e = estado.lotes[i];
      const el = this.marcas.get(l.id);
      const queda = e.campo + e.bolsa;
      const sale = this.mundo.tieneSalida(this.mundo.real, l, h);
      el.classList.toggle('sin-salida', !sale && queda > 0);
      el.classList.toggle('listo', queda === 0);
      el.classList.toggle('embolsado', e.bolsa > 0);
      el.classList.toggle('con-camiones', estado.camiones.some((c) => c.viaje && c.viaje.i === i));
      el.querySelector('u').style.width = `${Math.round((1 - queda / l.toneladas) * 100)}%`;
      el.querySelector('small').textContent = queda === 0 ? 'listo' : `${queda.toLocaleString('es-AR')} t${e.bolsa > 0 ? ' · bolsa' : ''}${!sale ? ' · sin salida' : ''}`;
    });
  }

  #geoViaje(v) {
    if (!this.geoViajes.has(v)) {
      const coords = geometriaRuta(this.mundo.grafo, this.mundo.acopioNodo, v, this.mundo.geometrias);
      const acum = [0];
      for (let i = 1; i < coords.length; i++) acum.push(acum[i - 1] + Math.hypot(coords[i][0] - coords[i - 1][0], coords[i][1] - coords[i - 1][1]));
      this.geoViajes.set(v, { coords, acum });
    }
    return this.geoViajes.get(v);
  }

  // "Hoy" mode: only which lots cannot take trucks out. The week's tonnes and trucks do not apply.
  lotesHoy(sinSalida) {
    if (!this.cargado) return;
    for (const l of this.mundo.lotes) {
      const el = this.marcas.get(l.id);
      const cortado = sinSalida.has(l.id);
      el.classList.remove('listo', 'embolsado', 'con-camiones');
      el.classList.toggle('sin-salida', cortado);
      el.querySelector('small').textContent = cortado ? 'sin salida' : '';
    }
  }

  // The route of a lot drawn without moving the camera (null removes it).
  dibujarRuta(ruta) {
    if (!this.cargado) return;
    const coords = ruta && geometriaRuta(this.mundo.grafo, this.mundo.acopioNodo, ruta, this.mundo.geometrias);
    this.map.getSource('ruta')?.setData({ type: 'FeatureCollection', features: coords ? [linea(coords)] : [] });
  }

  // Active trips: the route as a dashed line and a truck icon that goes empty, loads and comes back loaded.
  camiones(estado, t) {
    if (!this.cargado) return;
    const rutas = [];
    for (const c of estado.camiones) {
      const m = this.camionesMarca.get(c.id);
      const v = c.viaje;
      if (!v || t < v.sale) {
        if (m.visible) {
          m.marca.remove();
          m.visible = false;
        }
        continue;
      }
      const g = this.#geoViaje(v);
      rutas.push(linea(g.coords));
      // Trucks that leave together travel as a convoy, a little apart, so every icon can be seen.
      const fila = (Number(c.id.slice(1)) % 4) * 0.035;
      const f = Math.min(1, Math.max(0, (t - v.sale) / (v.vuelve - v.sale) - fila));
      const pos = f < 0.42 ? f / 0.42 : f < 0.58 ? 1 : (1 - f) / 0.42;
      const meta = pos * g.acum.at(-1);
      let i = 1;
      while (i < g.acum.length - 1 && g.acum[i] < meta) i++;
      const tramo = g.acum[i] - g.acum[i - 1] || 1;
      const q = (meta - g.acum[i - 1]) / tramo;
      m.marca.setLngLat([g.coords[i - 1][0] + q * (g.coords[i][0] - g.coords[i - 1][0]), g.coords[i - 1][1] + q * (g.coords[i][1] - g.coords[i - 1][1])]);
      m.el.classList.toggle('cargado', f >= 0.5);
      if (!m.visible) {
        m.marca.addTo(this.map);
        m.visible = true;
      }
    }
    const clave = estado.camiones.map((c) => c.viaje?.n ?? '-').join(',');
    if (clave !== this.claveViajes) {
      this.claveViajes = clave;
      this.map.getSource('viajes')?.setData({ type: 'FeatureCollection', features: rutas });
    }
  }

  limpiarViajes() {
    this.claveViajes = null;
    this.map.getSource('viajes')?.setData(vacio());
    for (const m of this.camionesMarca.values()) {
      if (m.visible) m.marca.remove();
      m.visible = false;
    }
  }

  // ---- Camera
  // The opening view, framed in the part of the map that the AI window leaves free.
  encuadrarInicio() {
    const hueco = this.huecoDerecha?.() ?? 0;
    this.map.fitBounds(this.inicio, { padding: { top: 24, right: 24 + hueco, bottom: 24, left: 24 }, duration: 0 });
  }

  // While the detail card is open (bottom left of the map) the framing leaves that corner free,
  // so the road or the route being shown never ends up under the card.
  // The floating AI window covers the right side of the map: `huecoDerecha()` says how many pixels.
  #margen(base = 70) {
    const ficha = this.control.seleccion;
    const ancho = this.map.getContainer().clientWidth;
    const hueco = this.huecoDerecha?.() ?? 0;
    const conFicha = ficha && ancho >= 640;
    if (!conFicha && !hueco) return base;
    const left = conFicha ? Math.min(410, ancho * 0.52) : base;
    // The two sides never eat the whole map: at least 220 px stay free for the framing.
    const right = Math.max(0, Math.min(base + hueco, ancho - left - 220));
    return { top: conFicha ? base + 30 : base, right, bottom: base, left };
  }

  #encuadrar(coords, opciones = {}) {
    if (!this.cargado) return;
    const b = new maplibregl.LngLatBounds();
    for (const c of coords) b.extend(c);
    const { padding, ...resto } = opciones;
    this.map.fitBounds(b, { padding: this.#margen(padding), maxZoom: 13.2, duration: 1400, ...resto });
  }

  enfocarZona() {
    if (!this.cargado) return;
    const hueco = this.huecoDerecha?.() ?? 0;
    this.map.fitBounds(this.limites, { padding: { top: 24, right: 24 + hueco, bottom: 24, left: 24 }, duration: 1400 });
  }

  #resaltarTramo(k) {
    this.seleccionK = k;
    if (!this.cargado) return;
    const c = this.previos ? this.previos[k] : 0;
    const color = esTierra(this.mundo.tramos[k].clase) ? [COLOR.verde, COLOR.amarillo, COLOR.rojo][c] : COLOR.asfalto;
    this.map.getSource('tramo-sel')?.setData({ type: 'FeatureCollection', features: [linea(this.mundo.geometrias[k], { color })] });
  }

  resaltarTramo(k) {
    this.#resaltarTramo(k);
  }

  quitarResaltado() {
    this.seleccionK = undefined;
    this.map.getSource('tramo-sel')?.setData(vacio());
  }

  quitarRuta() {
    this.map.getSource('ruta')?.setData(vacio());
    this.map.getSource('ruta-habitual')?.setData(vacio());
    this.alQuitarComparacion?.();
  }

  // The usual route of a lot (dashed) next to the alternative (solid), both in view with the cut road.
  compararRutas(alternativa, lote, kCortado) {
    if (!this.cargado) return;
    const g = (tramos) => geometriaRuta(this.mundo.grafo, this.mundo.acopioNodo, { tramos }, this.mundo.geometrias);
    const nueva = g(alternativa.tramos);
    const vieja = g(lote.habitual);
    this.map.getSource('ruta')?.setData({ type: 'FeatureCollection', features: [linea(nueva)] });
    this.map.getSource('ruta-habitual')?.setData({ type: 'FeatureCollection', features: [linea(vieja)] });
    if (kCortado !== undefined) this.#resaltarTramo(kCortado);
    this.#encuadrar([...nueva, ...vieja], { padding: 60 });
  }

  enfocarTramo(k) {
    this.#resaltarTramo(k);
    // Not too close: the neighbouring roads and the nearest lot give the road its context.
    this.#encuadrar(this.mundo.geometrias[k], { maxZoom: 11.7, padding: 110 });
  }

  enfocarRuta(ruta) {
    if (!this.cargado) return;
    const coords = geometriaRuta(this.mundo.grafo, this.mundo.acopioNodo, ruta, this.mundo.geometrias);
    this.map.getSource('ruta')?.setData({ type: 'FeatureCollection', features: [linea(coords)] });
    this.#encuadrar(coords);
  }

  enfocarViaje(viaje) {
    this.enfocarRuta(viaje);
  }

  enfocarLote(id) {
    const lote = this.mundo.lotes.find((l) => l.id === id);
    const p = this.control.hoy?.pronostico;
    const ruta = p
      ? p.ruta(lote, p.rango(this.momentoHoy())[0])
      : this.mundo.ruta(this.mundo.real, lote, this.control.h, this.control.decisionesEn(this.control.h).evitar[id]);
    // In "Hoy" a lot that is cut at some point of the moment gets no route.
    if (p && p.horasSinSalida(lote, this.momentoHoy()).length) {
      this.quitarRuta();
      if (this.cargado) this.map.flyTo({ center: [lote.lon, lote.lat], zoom: 11.6, duration: 1400 });
      return;
    }
    if (ruta) return this.enfocarRuta(ruta);
    this.quitarRuta();
    if (!this.cargado) return;
    this.map.flyTo({ center: [lote.lon, lote.lat], zoom: 11.6, duration: 1400 });
  }

  enfocarRutasActivas() {
    const coords = [];
    for (const c of this.control.estado.camiones) if (c.viaje) coords.push(...this.#geoViaje(c.viaje).coords);
    if (coords.length) this.#encuadrar(coords, { padding: 50 });
    else this.enfocarZona();
  }
}
