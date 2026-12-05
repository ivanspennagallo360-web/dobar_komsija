import Link from 'next/link'

import { buttonClasses } from '@/components/ui/Button'
import { Icon } from '@/components/ui/icons'

export default function ClientNotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-16 text-center">
      <Icon name="users" className="size-10 text-muted" />
      <h1 className="text-xl font-semibold">Klijent nije pronađen</h1>
      <p className="text-sm text-muted">Možda je link pogrešan ili klijent ne postoji.</p>
      <Link href="/klijenti" className={buttonClasses({ variant: 'primary' })}>
        Nazad na listu klijenata
      </Link>
    </div>
  )
}
