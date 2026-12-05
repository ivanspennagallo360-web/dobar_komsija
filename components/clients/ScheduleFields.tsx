'use client'

import { useState } from 'react'

import { Chip } from '@/components/ui/Chip'
import { Field, fieldAria } from '@/components/ui/Field'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { cn } from '@/lib/cn'
import type { ClientFormValues, FieldErrors, ScheduleType } from '@/lib/clients/schema'
import type { ServiceType } from '@/lib/clients/types'
import { MIN_ANCHOR_DATE, maxAnchorDate } from '@/lib/dates'
import { WEEKDAYS } from '@/lib/labels'
import { describeSchedule } from '@/lib/schedule/describe'

const TYPE_OPTIONS: ReadonlyArray<{ value: ScheduleType; label: string; hint: string }> = [
  { value: 'none', label: 'Bez redovnog odvoza', hint: 'Samo jednokratne usluge' },
  { value: 'weekly', label: 'Nedeljno', hint: 'Fiksni dani u nedelji' },
  { value: 'interval', label: 'Na svakih N dana', hint: 'Npr. na svaka 3 dana' },
]

type ScheduleFieldsProps = {
  initial: Pick<
    ClientFormValues,
    'schedule_type' | 'weekdays' | 'interval_days' | 'anchor_date' | 'service_type_id'
  >
  /** Svi tipovi; nude se aktivni, a skriven ostaje samo ako ga klijent već ima. */
  serviceTypes: ServiceType[]
  defaultAnchorDate: string
  errors: FieldErrors
}

function toScheduleType(value: string): ScheduleType {
  return value === 'weekly' || value === 'interval' ? value : 'none'
}

export function ScheduleFields({ initial, serviceTypes, defaultAnchorDate, errors }: ScheduleFieldsProps) {
  const options = serviceTypes.filter((type) => type.is_active || type.id === initial.service_type_id)

  const [type, setType] = useState<ScheduleType>(toScheduleType(initial.schedule_type))
  const [weekdays, setWeekdays] = useState<number[]>(initial.weekdays.map(Number))
  const [intervalDays, setIntervalDays] = useState(initial.interval_days)
  const [anchorDate, setAnchorDate] = useState(initial.anchor_date || defaultAnchorDate)
  const [serviceTypeId, setServiceTypeId] = useState(
    initial.service_type_id || options.find((option) => option.is_active)?.id || '',
  )

  const toggleDay = (day: number, checked: boolean) =>
    setWeekdays((current) =>
      checked ? [...new Set([...current, day])].sort((a, b) => a - b) : current.filter((d) => d !== day),
    )

  const serviceTypeName = options.find((option) => option.id === serviceTypeId)?.name
  const interval = Number(intervalDays)
  const preview =
    type === 'weekly' && weekdays.length > 0
      ? describeSchedule({
          recurrence_type: 'weekly',
          weekdays,
          interval_days: null,
          anchor_date: null,
          is_active: true,
          service_type: serviceTypeName ? { name: serviceTypeName } : null,
        })
      : type === 'interval' && Number.isInteger(interval) && interval >= 2 && interval <= 60
        ? describeSchedule({
            recurrence_type: 'interval',
            weekdays: null,
            interval_days: interval,
            anchor_date: anchorDate || null,
            is_active: true,
            service_type: serviceTypeName ? { name: serviceTypeName } : null,
          })
        : null

  const typeError = errors['schedule.type'] ?? errors.schedule

  return (
    <div className="flex flex-col gap-4">
      <fieldset>
        <legend className="sr-only">Učestalost odvoza</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {TYPE_OPTIONS.map((option) => {
            const checked = option.value === type
            return (
              <label
                key={option.value}
                className={cn(
                  'flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors',
                  'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand-500',
                  checked
                    ? 'border-brand-600 bg-brand-50 dark:border-brand-400 dark:bg-brand-400/10'
                    : 'border-border bg-surface hover:bg-surface-muted',
                )}
              >
                <input
                  type="radio"
                  name="schedule_type"
                  value={option.value}
                  checked={checked}
                  onChange={() => setType(option.value)}
                  className="mt-1 size-4 accent-brand-700 dark:accent-brand-400"
                />
                <span className="flex flex-col">
                  <span className="text-sm font-medium">{option.label}</span>
                  <span className="text-xs text-muted">{option.hint}</span>
                </span>
              </label>
            )
          })}
        </div>
        {typeError ? <p className="mt-1.5 text-sm text-danger">{typeError}</p> : null}
      </fieldset>

      {type === 'weekly' ? (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">
            Dani odvoza<span className="text-danger" aria-hidden="true"> *</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((day) => (
              <Chip
                key={day.value}
                name="weekdays"
                value={String(day.value)}
                checked={weekdays.includes(day.value)}
                onChange={(checked) => toggleDay(day.value, checked)}
                className="min-w-14"
              >
                <span aria-hidden="true">{day.short}</span>
                <span className="sr-only">{day.name}</span>
              </Chip>
            ))}
          </div>
          {errors['schedule.weekdays'] ? (
            <p className="text-sm text-danger">{errors['schedule.weekdays']}</p>
          ) : null}
        </fieldset>
      ) : null}

      {type === 'interval' ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Na svakih koliko dana"
            htmlFor="interval_days"
            required
            hint="Od 2 do 60 dana"
            error={errors['schedule.interval_days']}
          >
            <Input
              {...fieldAria('interval_days', errors['schedule.interval_days'], true)}
              name="interval_days"
              type="number"
              inputMode="numeric"
              min={2}
              max={60}
              step={1}
              placeholder="npr. 3"
              value={intervalDays}
              onChange={(event) => setIntervalDays(event.target.value)}
            />
          </Field>
          <Field
            label="Prvi odvoz"
            htmlFor="anchor_date"
            required
            hint="Sledeći termini se računaju od ovog datuma"
            error={errors['schedule.anchor_date']}
          >
            <Input
              {...fieldAria('anchor_date', errors['schedule.anchor_date'], true)}
              name="anchor_date"
              type="date"
              min={MIN_ANCHOR_DATE}
              max={maxAnchorDate(defaultAnchorDate)}
              value={anchorDate}
              onChange={(event) => setAnchorDate(event.target.value)}
            />
          </Field>
        </div>
      ) : null}

      {type !== 'none' ? (
        <Field
          label="Tip usluge"
          htmlFor="service_type_id"
          required
          error={errors['schedule.service_type_id']}
        >
          <Select
            {...fieldAria('service_type_id', errors['schedule.service_type_id'])}
            name="service_type_id"
            value={serviceTypeId}
            onChange={(event) => setServiceTypeId(event.target.value)}
          >
            <option value="" disabled>
              Izaberi tip usluge
            </option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
                {option.is_active ? '' : ' (skriven)'}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}

      {preview ? (
        <p className="rounded-lg bg-surface-muted px-3 py-2 text-sm">
          <span className="text-muted">Raspored: </span>
          {preview}
        </p>
      ) : null}
    </div>
  )
}
