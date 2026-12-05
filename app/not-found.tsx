import Link from 'next/link'

import { buttonClasses } from '@/components/ui/Button'
import { Icon } from '@/components/ui/icons'

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4 text-center">
      <Icon name="map" className="size-10 text-muted" />
      <h1 className="text-xl font-semibold">Stranica ne postoji</h1>
      <p className="text-sm text-muted">Proveri adresu ili se vrati na mapu.</p>
      <Link href="/" className={buttonClasses({ variant: 'primary' })}>
        Na mapu
      </Link>
    </main>
  )
}
