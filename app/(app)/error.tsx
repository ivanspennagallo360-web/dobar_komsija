'use client'

import Link from 'next/link'
import { useEffect } from 'react'

import { Button, buttonClasses } from '@/components/ui/Button'
import { Icon } from '@/components/ui/icons'

export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-16 text-center">
      <Icon name="alert" className="size-10 text-red-600 dark:text-red-400" />
      <h1 className="text-xl font-semibold">Nešto nije u redu</h1>
      <p className="text-sm text-muted">
        Stranica trenutno ne može da se učita. Proveri internet vezu i pokušaj ponovo.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="primary" onClick={() => retry()}>
          Pokušaj ponovo
        </Button>
        <Link href="/" className={buttonClasses({ variant: 'secondary' })}>
          Na mapu
        </Link>
      </div>
    </div>
  )
}
