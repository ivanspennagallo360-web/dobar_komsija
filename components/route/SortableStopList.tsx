'use client'

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type Modifier,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useId, useMemo } from 'react'

import { Icon } from '@/components/ui/icons'
import { cn } from '@/lib/cn'
import { clientDisplayName, formatAddress, formatUnit } from '@/lib/clients/format'
import { lateLabel } from '@/lib/labels'
import { lateDays, pendingServices } from '@/lib/pickups/optimistic'
import type { RouteStop } from '@/lib/pickups/types'

// Prevlačenje samo za ručicu (touch-none), pa ostatak liste normalno skroluje.
// dnd-kit je samo ponašanje; izgled je Tailwind.

/** Pomeranje samo po vertikali. */
const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 })
const MODIFIERS = [verticalOnly]

type SortableStopListProps = {
  stops: RouteStop[]
  onReorder: (ids: string[]) => void
  onOpen: (stop: RouteStop) => void
  onMenu: (stop: RouteStop) => void
}

export function SortableStopList({ stops, onReorder, onOpen, onMenu }: SortableStopListProps) {
  const id = useId()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const ids = useMemo(() => stops.map((stop) => stop.id), [stops])

  // Srpske poruke za čitače ekrana.
  const accessibility = useMemo(() => {
    const nameOf = (stopId: UniqueIdentifier) => {
      const stop = stops.find((item) => item.id === stopId)
      return stop ? clientDisplayName(stop.client) : 'stanica'
    }
    const positionOf = (stopId: UniqueIdentifier) => ids.indexOf(String(stopId)) + 1
    const announcements: Announcements = {
      onDragStart: ({ active }) => `Uzeta je stanica ${nameOf(active.id)}, mesto ${positionOf(active.id)} od ${ids.length}.`,
      onDragOver: ({ active, over }) =>
        over
          ? `Stanica ${nameOf(active.id)} je iznad mesta ${positionOf(over.id)}.`
          : `Stanica ${nameOf(active.id)} nije iznad liste.`,
      onDragEnd: ({ active, over }) =>
        over
          ? `Stanica ${nameOf(active.id)} je spuštena na mesto ${positionOf(over.id)}.`
          : `Stanica ${nameOf(active.id)} je spuštena.`,
      onDragCancel: ({ active }) => `Premeštanje je otkazano. Stanica ${nameOf(active.id)} je vraćena na svoje mesto.`,
    }
    return {
      announcements,
      screenReaderInstructions: {
        draggable:
          'Da premestiš stanicu, pritisni razmak ili Enter. Strelicama gore i dole menjaš mesto, razmakom ili Enterom je spuštaš, a Escape otkazuje.',
      },
    }
  }, [stops, ids])

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const from = ids.indexOf(String(active.id))
    const to = ids.indexOf(String(over.id))
    if (from === -1 || to === -1) return
    onReorder(arrayMove(ids, from, to))
  }

  return (
    <DndContext
      id={id}
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={MODIFIERS}
      accessibility={accessibility}
      onDragEnd={onDragEnd}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ol className="flex flex-col gap-2">
          {stops.map((stop, index) => (
            <SortableStopRow
              key={stop.id}
              stop={stop}
              number={index + 1}
              onOpen={onOpen}
              onMenu={onMenu}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  )
}

function SortableStopRow({
  stop,
  number,
  onOpen,
  onMenu,
}: {
  stop: RouteStop
  number: number
  onOpen: (stop: RouteStop) => void
  onMenu: (stop: RouteStop) => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: stop.id,
    attributes: { roleDescription: 'stanica koja se premešta' },
  })

  const name = clientDisplayName(stop.client)
  const unit = formatUnit(stop.client)
  const late = lateDays(stop)
  const hasLocation = stop.client.latitude !== null && stop.client.longitude !== null

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'relative flex items-center gap-1 rounded-xl border border-border bg-surface p-1.5 shadow-xs',
        isDragging && 'z-10 border-brand-300 shadow-lg ring-2 ring-brand-500/30 dark:border-brand-700',
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Premesti: ${name}`}
        className="grid size-11 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-500 active:cursor-grabbing"
      >
        <Icon name="grip" className="size-5" />
      </button>

      <button
        type="button"
        onClick={() => onOpen(stop)}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-1.5 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-brand-500"
      >
        <span
          className={cn(
            'grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold tabular-nums',
            number === 1
              ? 'bg-brand-700 text-white ring-4 ring-brand-500/25 dark:bg-brand-400 dark:text-brand-950'
              : 'bg-brand-50 text-brand-800 dark:bg-brand-400/15 dark:text-brand-200',
          )}
        >
          {number}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold">{name}</span>
          <span className="truncate text-sm text-muted">
            {formatAddress(stop.client)}
            {unit ? ` · ${unit}` : ''}
          </span>
          <span className="mt-1 flex flex-wrap gap-1.5">
            {pendingServices(stop).map((service) => (
              <span key={service.id} className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium">
                {service.service_type.name}
              </span>
            ))}
            {late > 0 ? (
              <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-500/10 dark:text-red-300">
                {lateLabel(late)}
              </span>
            ) : null}
            {!hasLocation ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-500/10 dark:text-red-300">
                <Icon name="pinOff" className="size-3.5" />
                Bez lokacije
              </span>
            ) : null}
          </span>
        </span>
      </button>

      <button
        type="button"
        onClick={() => onMenu(stop)}
        aria-label={`Status: ${name}`}
        className="grid size-11 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-500"
      >
        <Icon name="more" className="size-5" />
      </button>
    </li>
  )
}
