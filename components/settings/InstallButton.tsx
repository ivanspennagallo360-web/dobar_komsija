'use client'

import { useState, useSyncExternalStore } from 'react'

import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/icons'
import { getInstallState, getServerInstallState, promptInstall, subscribeToInstall } from '@/lib/pwa/install'

/** „Instaliraj aplikaciju“: ikonica na početnom ekranu, otvara se preko celog ekrana. */
export function InstallButton() {
  const state = useSyncExternalStore(subscribeToInstall, getInstallState, getServerInstallState)
  const [declined, setDeclined] = useState(false)

  if (state === 'installed') {
    return (
      <p className="flex items-center gap-2 text-sm">
        <Icon name="check" className="size-4 text-emerald-600 dark:text-emerald-400" />
        Aplikacija je instalirana na ovom uređaju.
      </p>
    )
  }

  if (state === 'available') {
    return (
      <div className="flex flex-col gap-2">
        <Button
          variant="primary"
          className="w-full sm:w-fit"
          onClick={async () => setDeclined(!(await promptInstall()))}
        >
          <Icon name="download" className="size-4" />
          Instaliraj aplikaciju
        </Button>
        {declined ? <p className="text-sm text-muted">Instalacija je otkazana. Možeš ponovo kad hoćeš.</p> : null}
      </div>
    )
  }

  if (state === 'ios') {
    return (
      <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm">
        <li>Otvori ovu stranicu u Safariju.</li>
        <li>Dodirni dugme „Deli“ (kvadrat sa strelicom nagore).</li>
        <li>Izaberi „Dodaj na početni ekran“, pa „Dodaj“.</li>
      </ol>
    )
  }

  return (
    <p className="text-sm text-muted">
      Na telefonu otvori aplikaciju u Chrome-u, pa u meniju (tri tačke gore desno) izaberi „Instaliraj aplikaciju“ ili
      „Dodaj na početni ekran“. Ako dugme ne vidiš ovde, pregledač to još ne nudi (npr. aplikacija nije otvorena preko
      https adrese).
    </p>
  )
}
