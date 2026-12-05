'use client'

import { useState, useTransition } from 'react'

import { archiveClientAction, restoreClientAction } from '@/app/(app)/klijenti/actions'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Icon, Spinner } from '@/components/ui/icons'

type ArchiveButtonProps = {
  clientId: string
  clientName: string
  archived: boolean
}

/** Arhiviranje (uz potvrdu) i vraćanje iz arhive. */
export function ArchiveButton({ clientId, clientName, archived }: ArchiveButtonProps) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  if (archived) {
    return (
      <div className="flex flex-col gap-1">
        <Button
          variant="primary"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              setError(null)
              const result = await restoreClientAction(clientId)
              if (!result.ok) setError(result.message)
            })
          }
        >
          {pending ? <Spinner /> : <Icon name="restore" className="size-4" />}
          Vrati iz arhive
        </Button>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      </div>
    )
  }

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setError(null)
          setOpen(true)
        }}
      >
        <Icon name="archive" className="size-4" />
        Arhiviraj
      </Button>
      <ConfirmDialog
        open={open}
        title="Arhivirati klijenta?"
        description={
          <p>
            „{clientName}“ nestaje sa mape i iz liste aktivnih klijenata, a njegovi odvozi na čekanju
            se otkazuju. Podaci i istorija ostaju sačuvani, a klijent može da se vrati iz arhive.
          </p>
        }
        confirmLabel="Arhiviraj"
        pending={pending}
        error={error}
        onCancel={() => setOpen(false)}
        onConfirm={() =>
          startTransition(async () => {
            const result = await archiveClientAction(clientId)
            if (result.ok) setOpen(false)
            else setError(result.message)
          })
        }
      />
    </>
  )
}
