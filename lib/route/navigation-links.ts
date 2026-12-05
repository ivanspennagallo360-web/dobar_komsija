// Linkovi koji otvaraju navigaciju u Google Maps ili Waze-u.
// Stanica bez lokacije traži adresu tekstom.

export type NavApp = 'google' | 'waze'

export const NAV_APP_LABELS: Record<NavApp, string> = {
  google: 'Google Maps',
  waze: 'Waze',
}

type Destination = {
  latitude: number | null
  longitude: number | null
  address: string
  settlement: string
}

function addressQuery(destination: Destination): string {
  return [destination.address, destination.settlement, 'Srbija'].filter(Boolean).join(', ')
}

export function navigationUrl(app: NavApp, destination: Destination): string {
  const hasCoordinates = destination.latitude !== null && destination.longitude !== null
  const coordinates = hasCoordinates ? `${destination.latitude},${destination.longitude}` : ''

  if (app === 'waze') {
    return hasCoordinates
      ? `https://waze.com/ul?ll=${coordinates}&navigate=yes`
      : `https://waze.com/ul?q=${encodeURIComponent(addressQuery(destination))}&navigate=yes`
  }

  const target = hasCoordinates ? coordinates : encodeURIComponent(addressQuery(destination))
  return `https://www.google.com/maps/dir/?api=1&destination=${target}&travelmode=driving`
}
