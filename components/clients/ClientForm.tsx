'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'

import { saveClientAction, type ClientFormState } from '@/app/(app)/klijenti/actions'
import {
  LocationPicker,
  locationQueryKey,
  useLocationPicker,
  type SettleResult,
} from '@/components/map/LocationPicker'
import { buttonClasses, Button } from '@/components/ui/Button'
import { Field, fieldAria } from '@/components/ui/Field'
import { Input } from '@/components/ui/Input'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { Textarea } from '@/components/ui/Textarea'
import { Icon, Spinner } from '@/components/ui/icons'
import {
  clientFormValuesFromFormData,
  validateClientForm,
  type ClientFormValues,
  type FieldErrors,
} from '@/lib/clients/schema'
import type { ServiceType } from '@/lib/clients/types'
import { SETTLEMENTS } from '@/lib/geocoding/settlements'
import { ScheduleFields } from './ScheduleFields'

type ClientFormProps = {
  mode: 'create' | 'edit'
  initialValues: ClientFormValues
  serviceTypes: ServiceType[]
  defaultAnchorDate: string
  cancelHref: string
}

const initialState: ClientFormState = { status: 'idle' }
const NO_ERRORS: FieldErrors = {}
const SETTLEMENT_SET = new Set(SETTLEMENTS.map((name) => name.toLowerCase()))

/**
 * Forma za dodavanje i izmenu klijenta.
 * Ključ bfcacheId: posle nove navigacije forma kreće iz početka, a dugme Nazad čuva unos.
 */
export function ClientForm(props: ClientFormProps) {
  const { bfcacheId } = useRouter()
  return <ClientFormInner key={bfcacheId} {...props} />
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4 shadow-xs sm:p-5">
      <h2 className="text-base font-semibold">{title}</h2>
      {description ? <p className="mt-0.5 text-sm text-muted">{description}</p> : null}
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </section>
  )
}

function initialLocation(values: ClientFormValues) {
  const latitude = Number(values.latitude)
  const longitude = Number(values.longitude)
  if (values.latitude === '' || values.longitude === '') return null
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
  const accuracy =
    values.location_accuracy === 'exact' || values.location_accuracy === 'approximate'
      ? values.location_accuracy
      : 'manual'
  return { latitude, longitude, accuracy } as const
}

type LocationNotice = 'needs_decision' | 'error'

function ClientFormInner({ mode, initialValues, serviceTypes, defaultAnchorDate, cancelHref }: ClientFormProps) {
  const [state, formAction, pending] = useActionState(saveClientAction, initialState)
  const [localErrors, setLocalErrors] = useState<FieldErrors | null>(null)
  // Odgovor servera koji je zastareo jer je posle njega krenulo novo slanje.
  const [supersededState, setSupersededState] = useState<ClientFormState | null>(null)
  const [locating, setLocating] = useState(false)
  const [locationNotice, setLocationNotice] = useState<LocationNotice | null>(null)
  const submittingRef = useRef(false)
  const locationSectionRef = useRef<HTMLDivElement>(null)

  const [clientType, setClientType] = useState<'household' | 'business'>(
    initialValues.client_type === 'business' ? 'business' : 'household',
  )
  const [buildingType, setBuildingType] = useState<'house' | 'apartment_building'>(
    initialValues.building_type === 'apartment_building' ? 'apartment_building' : 'house',
  )
  const [address, setAddress] = useState(initialValues.address)
  const [settlement, setSettlement] = useState(initialValues.settlement)

  const picker = useLocationPicker(
    initialLocation(initialValues),
    initialValues.address ? locationQueryKey(initialValues.address, initialValues.settlement) : null,
  )

  const formRef = useRef<HTMLFormElement>(null)
  const serverError = state.status === 'error' && state !== supersededState ? state : null
  const errors = localErrors ?? serverError?.fieldErrors ?? NO_ERRORS
  const formMessage = localErrors ? 'Proveri označena polja.' : serverError?.message

  // Poruka o lokaciji važi samo dok traje stanje na koje se odnosi.
  const locationMessage =
    locationNotice === 'needs_decision' && picker.status.kind === 'proposal'
      ? 'Za novu adresu je pronađena lokacija. Izaberi „Pomeri pin“ ili „Zadrži moj pin“, pa sačuvaj.'
      : locationNotice === 'error' && picker.status.kind === 'error'
        ? `Lokacija za ovu adresu nije proverena jer pretraga trenutno ne radi. Postavi pin ručno, pokušaj ponovo ili ponovo klikni „Sačuvaj“ da sačuvaš ${picker.location ? 'sa pinom koji je sada na mapi' : 'bez lokacije'}.`
        : undefined

  // Posle greške: fokus na prvo neispravno polje.
  useEffect(() => {
    if (errors === NO_ERRORS) return
    const firstInvalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (firstInvalid) {
      firstInvalid.focus({ preventScroll: true })
      firstInvalid.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
  }, [errors])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submittingRef.current || pending) return

    const formData = new FormData(event.currentTarget)
    setSupersededState(state)
    setLocationNotice(null)

    const result = validateClientForm(clientFormValuesFromFormData(formData))
    if (!result.ok) {
      setLocalErrors(result.fieldErrors)
      return
    }
    setLocalErrors(null)

    // Lokacija mora da odgovara adresi koja se čuva: sačekaj pretragu koja je u toku
    // ili je pokreni ako je adresa promenjena (npr. Enter bez napuštanja polja).
    submittingRef.current = true
    setLocating(true)
    let settled: SettleResult
    try {
      settled = await picker.settle(address, settlement)
    } finally {
      // Odavde do slanja nema više await-a, pa se dva slanja ne mogu preplesti.
      submittingRef.current = false
      setLocating(false)
    }

    if (settled.kind !== 'ready') {
      setLocationNotice(settled.kind)
      locationSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }

    const { location } = settled
    formData.set('latitude', location ? String(location.latitude) : '')
    formData.set('longitude', location ? String(location.longitude) : '')
    formData.set('location_accuracy', location?.accuracy ?? '')
    startTransition(() => formAction(formData))
  }

  const isBusiness = clientType === 'business'
  const isBuilding = buildingType === 'apartment_building'

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      {initialValues.id ? <input type="hidden" name="id" value={initialValues.id} /> : null}

      {formMessage ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-900 dark:bg-red-500/10 dark:text-red-200"
        >
          <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
          {formMessage}
        </p>
      ) : null}

      <Section title="Klijent">
        <SegmentedControl
          name="client_type"
          label="Tip klijenta"
          value={clientType}
          onChange={setClientType}
          options={[
            { value: 'household', label: 'Domaćinstvo', icon: <Icon name="home" className="size-4 shrink-0" /> },
            { value: 'business', label: 'Firma', icon: <Icon name="briefcase" className="size-4 shrink-0" /> },
          ]}
        />

        {/* Skriveno, a ne uklonjeno: unos ostaje ako se tip promeni pa vrati.
            disabled polje ne ide u formu, a server ionako briše naziv firme za domaćinstvo. */}
        <div className={isBusiness ? undefined : 'hidden'}>
          <Field label="Naziv firme" htmlFor="company_name" required error={errors.company_name}>
            <Input
              {...fieldAria('company_name', errors.company_name)}
              name="company_name"
              defaultValue={initialValues.company_name}
              autoComplete="organization"
              maxLength={120}
              disabled={!isBusiness}
            />
          </Field>
        </div>

        <Field
          label={isBusiness ? 'Kontakt osoba' : 'Ime i prezime'}
          htmlFor="full_name"
          required
          error={errors.full_name}
        >
          <Input
            {...fieldAria('full_name', errors.full_name)}
            name="full_name"
            defaultValue={initialValues.full_name}
            autoComplete="name"
            maxLength={120}
          />
        </Field>
      </Section>

      <Section title="Adresa">
        <Field label="Ulica i broj" htmlFor="address" required error={errors.address}>
          <Input
            {...fieldAria('address', errors.address)}
            name="address"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            onBlur={() => void picker.geocode(address, settlement)}
            autoComplete="street-address"
            placeholder="npr. Kralja Petra I 12"
            maxLength={200}
          />
        </Field>

        <Field
          label="Naselje"
          htmlFor="settlement"
          required
          hint="Grad ili selo; bitno za pronalaženje lokacije"
          error={errors.settlement}
        >
          <Input
            {...fieldAria('settlement', errors.settlement, true)}
            name="settlement"
            list="naselja"
            value={settlement}
            onChange={(event) => {
              const next = event.target.value
              setSettlement(next)
              // Izbor sa liste naselja odmah pokreće pretragu.
              if (SETTLEMENT_SET.has(next.trim().toLowerCase())) void picker.geocode(address, next)
            }}
            onBlur={() => void picker.geocode(address, settlement)}
            autoComplete="address-level2"
            maxLength={80}
          />
          <datalist id="naselja">
            {SETTLEMENTS.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </Field>
      </Section>

      <Section title="Objekat">
        <SegmentedControl
          name="building_type"
          label="Tip objekta"
          value={buildingType}
          onChange={setBuildingType}
          options={[
            { value: 'house', label: 'Kuća', icon: <Icon name="home" className="size-4 shrink-0" /> },
            { value: 'apartment_building', label: 'Zgrada', icon: <Icon name="building" className="size-4 shrink-0" /> },
          ]}
        />

        {/* Kao i naziv firme: skriveno za kuću, da unos ostane ako se tip vrati na zgradu. */}
        <div className={isBuilding ? 'grid grid-cols-3 gap-3' : 'hidden'}>
          <Field label="Ulaz" htmlFor="entrance" error={errors.entrance}>
            <Input
              {...fieldAria('entrance', errors.entrance)}
              name="entrance"
              defaultValue={initialValues.entrance}
              maxLength={20}
              disabled={!isBuilding}
            />
          </Field>
          <Field label="Sprat" htmlFor="floor" error={errors.floor}>
            <Input
              {...fieldAria('floor', errors.floor)}
              name="floor"
              defaultValue={initialValues.floor}
              maxLength={20}
              disabled={!isBuilding}
            />
          </Field>
          <Field label="Stan" htmlFor="apartment_number" error={errors.apartment_number}>
            <Input
              {...fieldAria('apartment_number', errors.apartment_number)}
              name="apartment_number"
              defaultValue={initialValues.apartment_number}
              maxLength={20}
              disabled={!isBuilding}
            />
          </Field>
        </div>

        <Field label="Interfon / šifra ulaza" htmlFor="entry_code" error={errors.entry_code}>
          <Input
            {...fieldAria('entry_code', errors.entry_code)}
            name="entry_code"
            defaultValue={initialValues.entry_code}
            autoComplete="off"
            maxLength={60}
          />
        </Field>
      </Section>

      <Section title="Kontakt i napomena">
        <Field label="Telefon" htmlFor="phone" hint="npr. 063 123 4567 ili 034 123 456" error={errors.phone}>
          <Input
            {...fieldAria('phone', errors.phone, true)}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            defaultValue={initialValues.phone}
            maxLength={30}
          />
        </Field>

        <Field label="Napomena" htmlFor="notes" error={errors.notes}>
          <Textarea
            {...fieldAria('notes', errors.notes)}
            name="notes"
            defaultValue={initialValues.notes}
            maxLength={2000}
            placeholder="npr. kanta je iza kuće, pas u dvorištu"
          />
        </Field>
      </Section>

      <div ref={locationSectionRef} className="scroll-mt-4">
        <Section title="Lokacija" description="Pin na mapi se nalazi iz adrese; možeš ga i ručno pomeriti.">
          <LocationPicker
            picker={picker}
            address={address}
            settlement={settlement}
            error={errors.location}
            notice={locationMessage}
          />
        </Section>
      </div>

      <Section title="Raspored odvoza">
        <ScheduleFields
          initial={initialValues}
          serviceTypes={serviceTypes}
          defaultAnchorDate={defaultAnchorDate}
          errors={errors}
        />
      </Section>

      <div className="sticky bottom-0 z-10 -mx-4 flex gap-2 border-t border-border bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:mx-0 sm:justify-end sm:rounded-b-2xl sm:px-0">
        <Link href={cancelHref} className={buttonClasses({ variant: 'secondary', className: 'flex-1 sm:flex-none' })}>
          Otkaži
        </Link>
        <Button type="submit" variant="primary" disabled={pending || locating} className="flex-1 sm:flex-none sm:min-w-36">
          {pending || locating ? <Spinner /> : <Icon name="check" className="size-4" />}
          {locating
            ? 'Tražim lokaciju…'
            : pending
              ? 'Čuvam…'
              : mode === 'create'
                ? 'Sačuvaj klijenta'
                : 'Sačuvaj izmene'}
        </Button>
      </div>
    </form>
  )
}
