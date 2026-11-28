// Geometry helpers shared by the pipeline scripts. Coordinates are [lon, lat].

export const CENTRO = { lat: -33.0899, lon: -61.7922 };
export const R_TIERRA_KM = 6371.0088;

const rad = (g) => (g * Math.PI) / 180;

export function haversineKm(lon1, lat1, lon2, lat2) {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_TIERRA_KM * Math.asin(Math.sqrt(a));
}

export function largoKm(coords) {
  let km = 0;
  for (let i = 1; i < coords.length; i++) {
    km += haversineKm(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]);
  }
  return km;
}

// Local equirectangular projection in metres, centred on the zone.
const KX = 111320 * Math.cos(rad(CENTRO.lat));
const KY = 110574;
export const aMetros = ([lon, lat]) => [(lon - CENTRO.lon) * KX, (lat - CENTRO.lat) * KY];
export const aLonLat = ([x, y]) => [x / KX + CENTRO.lon, y / KY + CENTRO.lat];

// Intersection point of segments p1-p2 and p3-p4 (metres), or null.
export function cruceSegmentos(p1, p2, p3, p4) {
  const d1x = p2[0] - p1[0];
  const d1y = p2[1] - p1[1];
  const d2x = p4[0] - p3[0];
  const d2y = p4[1] - p3[1];
  const den = d1x * d2y - d1y * d2x;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((p3[0] - p1[0]) * d2y - (p3[1] - p1[1]) * d2x) / den;
  const u = ((p3[0] - p1[0]) * d1y - (p3[1] - p1[1]) * d1x) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return [p1[0] + t * d1x, p1[1] + t * d1y];
}

export function distPuntoSegmento(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

// Minimum distance between two segments (metres). Zero when they intersect.
export function distSegmentos(a1, a2, b1, b2) {
  if (cruceSegmentos(a1, a2, b1, b2)) return 0;
  return Math.min(
    distPuntoSegmento(a1, b1, b2),
    distPuntoSegmento(a2, b1, b2),
    distPuntoSegmento(b1, a1, a2),
    distPuntoSegmento(b2, a1, a2),
  );
}

export function puntoMedio(coords) {
  const total = largoKm(coords);
  let acum = 0;
  for (let i = 1; i < coords.length; i++) {
    const d = haversineKm(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]);
    if (acum + d >= total / 2) {
      const f = d === 0 ? 0 : (total / 2 - acum) / d;
      return [
        coords[i - 1][0] + f * (coords[i][0] - coords[i - 1][0]),
        coords[i - 1][1] + f * (coords[i][1] - coords[i - 1][1]),
      ];
    }
    acum += d;
  }
  return coords[0];
}

export const redondear = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
