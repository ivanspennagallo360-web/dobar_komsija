import L from 'leaflet'

// Leaflet bez react-leaflet-a.
//
// Mapa se pravi u efektu i uništava u cleanup-u tog istog efekta. Tako preživljava
// kad React ugasi i ponovo pokrene efekte bez ponovnog montiranja komponente:
// - <Activity>: Next 16 sa cacheComponents čuva napuštene stranice skrivene
// - Strict Mode i Fast Refresh u dev režimu
//
// react-leaflet 5 to ne podnosi: mapu pravi u ref callback-u, a uništava u cleanup-u
// efekta. Posle povratka na stranicu ostane uništena mapa, pa slojevi padaju sa
// „Cannot read properties of undefined (reading 'appendChild')“.

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> saradnici'

export type MapViewState = {
  center: L.LatLngExpression
  zoom: number
}

/** Nova mapa sa OSM pločicama (u tamnoj temi ih invertuje CSS filter iz globals.css). */
export function createMap(container: HTMLElement, options: L.MapOptions & MapViewState): L.Map {
  const map = L.map(container, options)
  // crossOrigin: service worker kešira pločice kao 'cors' odgovore (neprozirni bi u
  // Chrome-u zauzimali mnogo više prostora).
  L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION, crossOrigin: true }).addTo(map)
  return map
}
