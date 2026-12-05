import type { MetadataRoute } from 'next'

/** Podaci za instalaciju aplikacije (PWA) na telefon. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Dobar Komšija',
    short_name: 'Komšija',
    description: 'Klijenti i odvoz otpada u Kragujevcu',
    lang: 'sr-Latn',
    dir: 'ltr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f4f7f7',
    theme_color: '#ffffff',
    categories: ['business', 'productivity'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      {
        name: 'Danas',
        short_name: 'Danas',
        url: '/danas',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Predstojeće usluge',
        short_name: 'Usluge',
        url: '/predstojece',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
  }
}
