// Routing over the segment network. Shortest path by kilometres that never uses a red segment.
// Yellow segments are allowed and reported. Pure functions, no dependencies.

import { ROJO, AMARILLO } from './semaforo.js';

// tramos: array of segment properties ({ id, u, v, km, ... }). Node ids are remapped to indices.
export function crearGrafo(tramos) {
  const indice = new Map();
  const nodo = (id) => {
    if (!indice.has(id)) indice.set(id, indice.size);
    return indice.get(id);
  };
  const a = new Int32Array(tramos.length);
  const b = new Int32Array(tramos.length);
  tramos.forEach((t, k) => {
    a[k] = nodo(t.u);
    b[k] = nodo(t.v);
  });
  const ady = Array.from({ length: indice.size }, () => []);
  tramos.forEach((t, k) => {
    if (t.privado) return; // private access roads are never part of a route
    ady[a[k]].push(k);
    ady[b[k]].push(k);
  });
  return { tramos, indice, a, b, ady, n: indice.size };
}

class Monticulo {
  constructor() {
    this.d = [];
    this.v = [];
  }
  get size() {
    return this.d.length;
  }
  push(dist, valor) {
    let i = this.d.length;
    this.d.push(dist);
    this.v.push(valor);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.d[p] <= this.d[i]) break;
      [this.d[p], this.d[i]] = [this.d[i], this.d[p]];
      [this.v[p], this.v[i]] = [this.v[i], this.v[p]];
      i = p;
    }
  }
  pop() {
    const d0 = this.d[0];
    const v0 = this.v[0];
    const dl = this.d.pop();
    const vl = this.v.pop();
    if (this.d.length) {
      this.d[0] = dl;
      this.v[0] = vl;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < this.d.length && this.d[l] < this.d[m]) m = l;
        if (r < this.d.length && this.d[r] < this.d[m]) m = r;
        if (m === i) break;
        [this.d[m], this.d[i]] = [this.d[i], this.d[m]];
        [this.v[m], this.v[i]] = [this.v[i], this.v[m]];
        i = m;
      }
    }
    return [d0, v0];
  }
}

// Distances from one node to every node. colorDe(k) gives the colour of segment k (0, 1 or 2);
// evitar is an optional Set of segment indices that must not be used.
export function distancias(grafo, origen, colorDe, evitar) {
  const dist = new Float64Array(grafo.n).fill(Infinity);
  const previo = new Int32Array(grafo.n).fill(-1); // segment used to reach each node
  const cola = new Monticulo();
  dist[origen] = 0;
  cola.push(0, origen);
  while (cola.size) {
    const [d, n] = cola.pop();
    if (d > dist[n]) continue;
    for (const k of grafo.ady[n]) {
      if (colorDe(k) === ROJO || (evitar && evitar.has(k))) continue;
      const otro = grafo.a[k] === n ? grafo.b[k] : grafo.a[k];
      const nd = d + grafo.tramos[k].km;
      if (nd < dist[otro]) {
        dist[otro] = nd;
        previo[otro] = k;
        cola.push(nd, otro);
      }
    }
  }
  return { dist, previo };
}

// Route between the depot node and a lot that sits in the middle of its access segment.
// Returns null when the lot has no way out (its access segment or every path is red).
export function rutaLote(grafo, acopioNodo, accesoK, colorDe, evitar, arbol) {
  if (colorDe(accesoK) === ROJO || (evitar && evitar.has(accesoK))) return null;
  const { dist, previo } = arbol ?? distancias(grafo, acopioNodo, colorDe, evitar);
  const acceso = grafo.tramos[accesoK];
  const ua = grafo.a[accesoK];
  const ub = grafo.b[accesoK];
  // The access segment is used from its nearest end, without going through the segment itself.
  let fin = dist[ua] <= dist[ub] ? ua : ub;
  if (previo[fin] === accesoK) fin = fin === ua ? ub : ua;
  if (!Number.isFinite(dist[fin])) return null;
  const ks = [accesoK];
  let n = fin;
  while (n !== acopioNodo) {
    const k = previo[n];
    if (k < 0) return null;
    ks.push(k);
    n = grafo.a[k] === n ? grafo.b[k] : grafo.a[k];
  }
  ks.reverse(); // from the depot to the lot
  return {
    km: dist[fin] + acceso.km / 2,
    tramos: ks,
    amarillos: ks.filter((k) => colorDe(k) === AMARILLO),
  };
}

// Line geometry of a route (array of [lon, lat]) from the depot to the lot.
// geometrias[k] holds the coordinates of segment k.
export function geometriaRuta(grafo, acopioNodo, ruta, geometrias) {
  const linea = [];
  let n = acopioNodo;
  ruta.tramos.forEach((k, i) => {
    let coords = geometrias[k];
    const alDerecho = grafo.a[k] === n;
    if (!alDerecho) coords = [...coords].reverse();
    if (i === ruta.tramos.length - 1) coords = coords.slice(0, Math.max(2, Math.ceil(coords.length / 2)));
    for (const c of coords) linea.push(c);
    n = alDerecho ? grafo.b[k] : grafo.a[k];
  });
  return linea;
}

export const mismosTramos = (r1, r2) => r1 && r2 && r1.tramos.length === r2.tramos.length && r1.tramos.every((k, i) => k === r2.tramos[i]);
