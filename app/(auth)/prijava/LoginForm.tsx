'use client'

import { useSearchParams } from 'next/navigation'
import { Suspense, useActionState } from 'react'

import { Button } from '@/components/ui/Button'
import { Field } from '@/components/ui/Field'
import { Input } from '@/components/ui/Input'
import { Icon, Spinner } from '@/components/ui/icons'
import { login, type LoginState } from './actions'

const initialState: LoginState = {}

/** Skriveno polje sa putanjom na koju se ide posle prijave (?next=…). */
function NextField() {
  const next = useSearchParams().get('next') ?? '/'
  return <input type="hidden" name="next" value={next} />
}

export function LoginForm() {
  const [state, formAction, pending] = useActionState(login, initialState)

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {/* useSearchParams traži Suspense; forma je i dalje u statičnom shell-u. */}
      <Suspense fallback={null}>
        <NextField />
      </Suspense>

      <Field label="Email" htmlFor="email">
        <Input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          defaultValue={state.email}
          aria-invalid={state.error ? true : undefined}
        />
      </Field>

      <Field label="Lozinka" htmlFor="password">
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={state.error ? true : undefined}
        />
      </Field>

      {state.error ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800 dark:bg-red-500/10 dark:text-red-300"
        >
          <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
          {state.error}
        </p>
      ) : null}

      <Button type="submit" variant="primary" disabled={pending} className="mt-1 w-full">
        {pending ? <Spinner /> : null}
        {pending ? 'Prijavljivanje…' : 'Prijavi se'}
      </Button>
    </form>
  )
}
