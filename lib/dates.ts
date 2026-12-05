export const APP_TIME_ZONE = 'Europe/Belgrade'

/** Današnji datum u Beogradu kao 'YYYY-MM-DD'. */
export function todayInBelgrade(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/** Najraniji dozvoljen datum prvog odvoza (raspored na N dana). */
export const MIN_ANCHOR_DATE = '2020-01-01'

/** 'YYYY-MM-DD' pomeren za n godina, bez Date objekta; 29. februar u neprestupnoj godini → 28. */
export function addYearsIso(isoDate: string, years: number): string {
  const year = Number(isoDate.slice(0, 4)) + years
  const monthDay = isoDate.slice(5)
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  return `${year}-${monthDay === '02-29' && !isLeap ? '02-28' : monthDay}`
}

/** Najkasniji dozvoljen datum prvog odvoza: godinu dana od danas. */
export function maxAnchorDate(today: string = todayInBelgrade()): string {
  return addYearsIso(today, 1)
}

/** '2026-12-05' → '5. 12. 2026.' (bez vremenskih zona). */
export function formatDateSr(isoDate: string): string {
  const [year, month, day] = isoDate.split('-')
  if (!year || !month || !day) return isoDate
  return `${Number(day)}. ${Number(month)}. ${year}.`
}

const MS_PER_DAY = 86_400_000

function isoToUtcMs(isoDate: string): number {
  const [year, month, day] = isoDate.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

/** 'YYYY-MM-DD' pomeren za n dana (kalendarski, bez vremenskih zona). */
export function addDaysIso(isoDate: string, days: number): string {
  return new Date(isoToUtcMs(isoDate) + days * MS_PER_DAY).toISOString().slice(0, 10)
}

/** Broj dana od `from` do `to` ('2026-12-01' → '2026-12-03' = 2). */
export function daysBetweenIso(from: string, to: string): number {
  return Math.round((isoToUtcMs(to) - isoToUtcMs(from)) / MS_PER_DAY)
}

const timeFormatter = new Intl.DateTimeFormat('sr-Latn', {
  timeZone: APP_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** Vreme u Beogradu, npr. '14:05' (isto na serveru i u browseru). */
export function formatTimeSr(timestamp: string): string {
  return timeFormatter.format(new Date(timestamp))
}

const WEEKDAY_NAMES = ['nedelja', 'ponedeljak', 'utorak', 'sreda', 'četvrtak', 'petak', 'subota']

/** '2026-12-03' → 'četvrtak'. */
export function weekdayNameSr(isoDate: string): string {
  return WEEKDAY_NAMES[new Date(isoToUtcMs(isoDate)).getUTCDay()]
}

// ---------------------------------------------------------------------------
// Meseci i nedelje (Kalendar, Istorija)
// ---------------------------------------------------------------------------

export const MONTH_NAMES_SR = [
  'januar',
  'februar',
  'mart',
  'april',
  'maj',
  'jun',
  'jul',
  'avgust',
  'septembar',
  'oktobar',
  'novembar',
  'decembar',
] as const

/** Genitiv meseca, za „5. decembra“. */
const MONTH_NAMES_GENITIVE_SR = [
  'januara',
  'februara',
  'marta',
  'aprila',
  'maja',
  'juna',
  'jula',
  'avgusta',
  'septembra',
  'oktobra',
  'novembra',
  'decembra',
] as const

/** 'YYYY-MM' ili 'YYYY-MM-DD' → 'decembar 2026.' */
export function formatMonthSr(isoDateOrMonth: string): string {
  const year = isoDateOrMonth.slice(0, 4)
  const month = Number(isoDateOrMonth.slice(5, 7))
  return `${MONTH_NAMES_SR[month - 1] ?? ''} ${year}.`
}

/** '2026-12-05' → '5. decembar' (dan i mesec rečima, bez godine). */
export function formatDayMonthSr(isoDate: string): string {
  const month = Number(isoDate.slice(5, 7))
  return `${Number(isoDate.slice(8, 10))}. ${MONTH_NAMES_SR[month - 1] ?? ''}`
}

/** '2026-12-05' → '5. decembra' (za „od 5. decembra“). */
export function formatDayMonthGenitiveSr(isoDate: string): string {
  const month = Number(isoDate.slice(5, 7))
  return `${Number(isoDate.slice(8, 10))}. ${MONTH_NAMES_GENITIVE_SR[month - 1] ?? ''}`
}

/** Prvi dan meseca: '2026-12-17' → '2026-12-01'. */
export function startOfMonthIso(isoDate: string): string {
  return `${isoDate.slice(0, 7)}-01`
}

/** Poslednji dan meseca: '2026-02-10' → '2026-02-28'. */
export function endOfMonthIso(isoDate: string): string {
  return addDaysIso(addMonthsIso(startOfMonthIso(isoDate), 1), -1)
}

/** Prvi dan meseca pomeren za n meseci: '2026-12-17', 1 → '2027-01-01'. */
export function addMonthsIso(isoDate: string, months: number): string {
  const year = Number(isoDate.slice(0, 4))
  const month = Number(isoDate.slice(5, 7)) - 1 + months
  const targetYear = year + Math.floor(month / 12)
  const targetMonth = ((month % 12) + 12) % 12
  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth + 1).padStart(2, '0')}-01`
}

/** ISO dan u nedelji: 1 = ponedeljak … 7 = nedelja. */
export function isoWeekdayOf(isoDate: string): number {
  const day = new Date(isoToUtcMs(isoDate)).getUTCDay()
  return day === 0 ? 7 : day
}

/** Ponedeljak nedelje kojoj dan pripada (nedelja počinje ponedeljkom). */
export function startOfIsoWeek(isoDate: string): string {
  return addDaysIso(isoDate, 1 - isoWeekdayOf(isoDate))
}

export type MonthGridDay = {
  /** 'YYYY-MM-DD' */
  date: string
  /** Dan pripada prikazanom mesecu. */
  inMonth: boolean
}

/** Mreža meseca 6×7 (42 dana), od ponedeljka; dani susednih meseci su označeni. */
export function monthGrid(isoMonth: string): MonthGridDay[] {
  const first = startOfMonthIso(isoMonth)
  const start = startOfIsoWeek(first)
  const prefix = first.slice(0, 7)
  return Array.from({ length: 42 }, (_, index) => {
    const date = addDaysIso(start, index)
    return { date, inMonth: date.startsWith(prefix) }
  })
}

/** Nedelja od ponedeljka: '2026-11-30' → '30. 11. – 6. 12.' */
export function formatWeekRangeSr(weekStart: string): string {
  const end = addDaysIso(weekStart, 6)
  const short = (iso: string) => `${Number(iso.slice(8, 10))}. ${Number(iso.slice(5, 7))}.`
  return `${short(weekStart)} – ${short(end)}`
}

/** „Danas“, „Sutra“, „Juče“ ili „ponedeljak, 7. 12.“ */
export function relativeDaySr(isoDate: string, today: string): string {
  const days = daysBetweenIso(today, isoDate)
  if (days === 0) return 'Danas'
  if (days === 1) return 'Sutra'
  if (days === -1) return 'Juče'
  return `${weekdayNameSr(isoDate)}, ${Number(isoDate.slice(8, 10))}. ${Number(isoDate.slice(5, 7))}.`
}

/** Prvo slovo veliko: 'ponedeljak' → 'Ponedeljak'. */
export function capitalizeSr(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Ispravan 'YYYY-MM-DD' (postoji takav dan). */
export function isIsoDate(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  return new Date(isoToUtcMs(value)).toISOString().slice(0, 10) === value
}

/** Ispravan 'YYYY-MM'. */
export function isIsoMonth(value: string | null | undefined): value is string {
  return Boolean(value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value))
}

const hourFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: APP_TIME_ZONE,
  hour: '2-digit',
  hourCycle: 'h23',
})

/** Sat u Beogradu (0–23). */
export function belgradeHour(now: Date = new Date()): number {
  return Number(hourFormatter.format(now))
}
