import type { Metadata } from 'next'

import { Icon } from '@/components/ui/icons'
import { LoginForm } from './LoginForm'

export const metadata: Metadata = {
  title: 'Prijava',
}

export default function LoginPage() {
  return (
    <div className="w-full max-w-sm">
      <div className="mb-6 flex flex-col items-center gap-3 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-brand-700 text-white shadow-sm dark:bg-brand-400 dark:text-brand-950">
          <Icon name="recycle" className="size-7" />
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dobar Komšija</h1>
          <p className="mt-1 text-sm text-muted">Prijavi se da vidiš klijente i odvoze.</p>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
        <LoginForm />
      </div>

      <p className="mt-6 text-center text-xs text-muted">
        Nalog pravi administrator; javne registracije nema.
      </p>
    </div>
  )
}
