import type { IconName } from '@/components/ui/icons'

export type NavItem = {
  href: string
  label: string
  icon: IconName
  /** Nedovršene stavke su sive, nisu linkovi i imaju oznaku „Uskoro“. */
  ready: boolean
}

export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/', label: 'Mapa', icon: 'map', ready: true },
  { href: '/klijenti', label: 'Klijenti', icon: 'users', ready: true },
  { href: '/danas', label: 'Danas', icon: 'today', ready: true },
  { href: '/predstojece', label: 'Predstojeće usluge', icon: 'upcoming', ready: true },
  { href: '/kalendar', label: 'Kalendar', icon: 'calendar', ready: true },
  { href: '/istorija', label: 'Istorija', icon: 'history', ready: true },
  { href: '/podesavanja', label: 'Podešavanja', icon: 'settings', ready: true },
]
