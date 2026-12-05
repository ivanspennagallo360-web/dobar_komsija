// Geometrija bez zavisnosti: udaljenost i rezervna matrica vremena vožnje.

export type LatLng = readonly [lat: number, lng: number]

const EARTH_RADIUS_M = 6_371_008.8

/** Udaljenost po vazdušnoj liniji, u metrima. */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const toRad = Math.PI / 180
  const dLat = (b[0] - a[0]) * toRad
  const dLng = (b[1] - a[1]) * toRad
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * toRad) * Math.cos(b[0] * toRad) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Put je duži od vazdušne linije; 1,3 je uobičajen faktor za gradske ulice. */
const DETOUR_FACTOR = 1.3
/** 30 km/h u m/s. */
const FALLBACK_SPEED_MPS = 30 / 3.6

/** Procena vremena vožnje u sekundama, kad OSRM ne radi. */
export function straightLineSeconds(a: LatLng, b: LatLng): number {
  return (haversineMeters(a, b) * DETOUR_FACTOR) / FALLBACK_SPEED_MPS
}

/** Rezervna matrica vremena (sekunde) između svih tačaka. */
export function straightLineMatrix(points: readonly LatLng[]): number[][] {
  return points.map((from, i) => points.map((to, j) => (i === j ? 0 : straightLineSeconds(from, to))))
}
