'use client'

import { useCallback, useState } from 'react'

import { cn } from '@/lib/cn'

// Stubičasti grafikon kroz vreme (Istorija), po dataviz smernicama:
// - glavni stub (≤ 24 px, zaobljen samo na vrhu) i uz njega tanji stub druge serije,
//   sa 2 px razmaka; boje --chart-1 i --chart-2 (proverene za obe teme)
// - tanke, pune linije mreže; tekst uvek u bojama teksta, nikad u boji serije
// - broj samo iznad poslednjeg (tekućeg) perioda; ostalo nose opis na dodir/fokus i tabela
// Crta se u pikselima izmerene širine (ResizeObserver), pa debljina stubova ne zavisi
// od veličine ekrana.

export type BarDatum = {
  key: string
  /** Kratka oznaka na osi, npr. „5.“ ili „dec“. */
  axisLabel: string
  /** Pun naziv perioda za opis, npr. „subota, 5. 12.“. */
  title: string
  value: number
  secondary: number
}

type BarChartProps = {
  data: BarDatum[]
  valueLabel: string
  secondaryLabel: string
  /** Opis grafikona za čitače ekrana. */
  description: string
}

const HEIGHT = 180
const MARGIN = { top: 22, right: 4, bottom: 24, left: 30 }
const MAIN_MAX = 24
const SECONDARY_MAX = 8
const GAP = 2

function niceStep(max: number): number {
  if (max <= 4) return 1
  const rough = max / 4
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  for (const factor of [1, 2, 2.5, 5, 10]) {
    if (factor * magnitude >= rough) return factor * magnitude
  }
  return 10 * magnitude
}

/** Putanja stuba: zaobljen vrh (r), ravna osnova na y0. */
function barPath(x: number, width: number, y0: number, height: number, radius: number): string {
  const r = Math.min(radius, width / 2, height)
  const top = y0 - height
  return [
    `M${x},${y0}`,
    `V${top + r}`,
    `Q${x},${top} ${x + r},${top}`,
    `H${x + width - r}`,
    `Q${x + width},${top} ${x + width},${top + r}`,
    `V${y0}`,
    'Z',
  ].join(' ')
}

export function BarChart({ data, valueLabel, secondaryLabel, description }: BarChartProps) {
  const [width, setWidth] = useState(0)
  const [active, setActive] = useState<number | null>(null)

  const measure = useCallback((node: HTMLDivElement | null) => {
    if (!node) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const max = Math.max(1, ...data.map((item) => Math.max(item.value, item.secondary)))
  const step = niceStep(max)
  const top = Math.ceil(max / step) * step
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, index) => index * step)

  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right)
  const slot = data.length > 0 ? plotWidth / data.length : 0
  const mainWidth = Math.max(2, Math.min(MAIN_MAX, slot * 0.5))
  const secondaryWidth = Math.max(2, Math.min(SECONDARY_MAX, slot * 0.18))
  const groupWidth = mainWidth + GAP + secondaryWidth
  const y0 = MARGIN.top + HEIGHT
  const scale = (value: number) => (value / top) * HEIGHT

  // Oznake na osi: svaka n-ta, da se ne preklapaju (otprilike 7 px po znaku).
  const longest = Math.max(1, ...data.map((item) => item.axisLabel.length))
  const labelEvery = slot > 0 ? Math.max(1, Math.ceil((longest * 7 + 6) / slot)) : 1
  const lastIndex = data.length - 1

  const activeDatum = active !== null ? data[active] : null
  const tooltipLeft =
    active !== null ? Math.min(Math.max(MARGIN.left + slot * (active + 0.5), 80), Math.max(80, width - 80)) : 0

  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="sr-only">{description}</figcaption>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted" aria-hidden="true">
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-chart-1" />
          {valueLabel}
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-1.5 rounded-sm bg-chart-2" />
          {secondaryLabel}
        </li>
      </ul>

      <div ref={measure} className="relative w-full" style={{ height: HEIGHT + MARGIN.top + MARGIN.bottom }}>
        {width > 0 ? (
          <svg width={width} height={HEIGHT + MARGIN.top + MARGIN.bottom} role="group" aria-label={description}>
            {ticks.map((tick) => {
              const y = y0 - scale(tick)
              return (
                <g key={tick} aria-hidden="true">
                  <line
                    x1={MARGIN.left}
                    x2={width - MARGIN.right}
                    y1={y + 0.5}
                    y2={y + 0.5}
                    stroke="var(--border)"
                    strokeWidth={1}
                  />
                  <text
                    x={MARGIN.left - 6}
                    y={y}
                    dy="0.32em"
                    textAnchor="end"
                    className="fill-muted text-[11px] tabular-nums"
                  >
                    {tick}
                  </text>
                </g>
              )
            })}

            {data.map((item, index) => {
              const slotX = MARGIN.left + slot * index
              const x = slotX + (slot - groupWidth) / 2
              const mainHeight = scale(item.value)
              const secondaryHeight = scale(item.secondary)
              const isActive = active === index
              const showLabel = (lastIndex - index) % labelEvery === 0
              return (
                <g key={item.key}>
                  {isActive ? (
                    <rect
                      x={slotX + 1}
                      y={MARGIN.top - 4}
                      width={Math.max(0, slot - 2)}
                      height={HEIGHT + 4}
                      rx={4}
                      className="fill-surface-muted"
                      aria-hidden="true"
                    />
                  ) : null}
                  {item.value > 0 ? (
                    <path d={barPath(x, mainWidth, y0, mainHeight, 4)} className="fill-chart-1" aria-hidden="true" />
                  ) : null}
                  {item.secondary > 0 ? (
                    <path
                      d={barPath(x + mainWidth + GAP, secondaryWidth, y0, secondaryHeight, 3)}
                      className="fill-chart-2"
                      aria-hidden="true"
                    />
                  ) : null}
                  {index === lastIndex && item.value > 0 ? (
                    <text
                      x={x + mainWidth / 2}
                      y={y0 - mainHeight - 6}
                      textAnchor="middle"
                      className="fill-foreground text-xs font-semibold tabular-nums"
                      aria-hidden="true"
                    >
                      {item.value}
                    </text>
                  ) : null}
                  {showLabel ? (
                    <text
                      x={slotX + slot / 2}
                      y={y0 + 16}
                      textAnchor="middle"
                      className={cn('text-[11px] tabular-nums', index === lastIndex ? 'fill-foreground font-semibold' : 'fill-muted')}
                      aria-hidden="true"
                    >
                      {item.axisLabel}
                    </text>
                  ) : null}
                  {/* Površina za dodir i fokus: ceo pojas perioda, veća od stuba. */}
                  <rect
                    x={slotX}
                    y={MARGIN.top - 4}
                    width={Math.max(0, slot)}
                    height={HEIGHT + MARGIN.bottom + 4}
                    fill="transparent"
                    tabIndex={0}
                    role="img"
                    aria-label={`${item.title}: ${valueLabel.toLowerCase()} ${item.value}, ${secondaryLabel.toLowerCase()} ${item.secondary}`}
                    className="outline-none focus-visible:stroke-brand-500 focus-visible:stroke-2"
                    onPointerEnter={() => setActive(index)}
                    onPointerLeave={() => setActive((current) => (current === index ? null : current))}
                    onFocus={() => setActive(index)}
                    onBlur={() => setActive((current) => (current === index ? null : current))}
                  />
                </g>
              )
            })}

            <line
              x1={MARGIN.left}
              x2={width - MARGIN.right}
              y1={y0 + 0.5}
              y2={y0 + 0.5}
              stroke="var(--muted)"
              strokeOpacity={0.5}
              strokeWidth={1}
              aria-hidden="true"
            />
          </svg>
        ) : null}

        {activeDatum ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 z-10 flex min-w-36 -translate-x-1/2 flex-col gap-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm shadow-lg"
            style={{ left: tooltipLeft }}
          >
            <span className="text-xs text-muted">{activeDatum.title}</span>
            <span className="flex items-center gap-2">
              <span className="h-0.5 w-3 rounded-full bg-chart-1" />
              <span className="font-semibold tabular-nums">{activeDatum.value}</span>
              <span className="text-muted">{valueLabel}</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="h-0.5 w-3 rounded-full bg-chart-2" />
              <span className="font-semibold tabular-nums">{activeDatum.secondary}</span>
              <span className="text-muted">{secondaryLabel}</span>
            </span>
          </div>
        ) : null}
      </div>
    </figure>
  )
}
