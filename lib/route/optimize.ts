// Redosled stanica: otvorena ruta sa fiksnim početkom (čvor 0) i slobodnim krajem.
// Bez zavisnosti i bez nasumičnosti: isti ulaz daje isti redosled (osim kad se potroši
// vremenski budžet, vidi dole).
//
// matrix[i][j] je vreme vožnje od i do j u sekundama. Matrica može biti nesimetrična
// (jednosmerne ulice), pa se troškovi uvek računaju u smeru vožnje.
//
// 1. „Najbliži sused“ od početka
// 2. 2-opt (okretanje dela rute) i or-opt (premeštanje 1–3 uzastopne stanice, i
//    okrenuto) dok ima poboljšanja, najviše TIME_BUDGET_MS. Primenjuju se samo
//    poboljšanja, pa rezultat nikad nije gori od „najbližeg suseda“. Budžet čuva
//    server (i radnika koji čeka) kod velikog broja stanica: posle njega ostaje
//    najbolji redosled nađen do tada.

type Matrix = readonly (readonly number[])[]

const UNREACHABLE = 1e9
const EPSILON = 1e-7
const MAX_MOVES = 20_000
const MAX_SEGMENT = 3
const TIME_BUDGET_MS = 200

/** Matrica bez NaN/Infinity/negativnih vrednosti (npr. nedostupan par iz OSRM-a). */
function sanitize(matrix: Matrix): number[][] {
  return matrix.map((row, i) =>
    row.map((value, j) => (i === j ? 0 : Number.isFinite(value) && value >= 0 ? value : UNREACHABLE)),
  )
}

/** Trošak puta po redosledu. */
export function pathCost(matrix: Matrix, order: readonly number[]): number {
  let total = 0
  for (let k = 0; k + 1 < order.length; k++) total += matrix[order[k]][order[k + 1]]
  return total
}

export function nearestNeighborPath(matrix: Matrix): number[] {
  const n = matrix.length
  if (n === 0) return []
  const visited = new Array<boolean>(n).fill(false)
  const order = [0]
  visited[0] = true
  let current = 0
  for (let step = 1; step < n; step++) {
    let best = -1
    for (let j = 0; j < n; j++) {
      if (visited[j]) continue
      // Strogo manje: kod jednakih vremena pobeđuje manji indeks.
      if (best === -1 || matrix[current][j] < matrix[current][best]) best = j
    }
    visited[best] = true
    order.push(best)
    current = best
  }
  return order
}

/** Prvo poboljšanje okretanjem dela rute; vraća novi redosled ili null. */
function twoOptMove(d: number[][], order: number[]): number[] | null {
  const n = order.length
  // forward[k]: trošak od pozicije 0 do k; backward[k]: isti delovi vožnjom unazad.
  const forward = new Array<number>(n).fill(0)
  const backward = new Array<number>(n).fill(0)
  for (let k = 1; k < n; k++) {
    forward[k] = forward[k - 1] + d[order[k - 1]][order[k]]
    backward[k] = backward[k - 1] + d[order[k]][order[k - 1]]
  }

  for (let i = 1; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      const before = order[i - 1]
      const after = j + 1 < n ? order[j + 1] : -1
      const oldCost =
        d[before][order[i]] + (forward[j] - forward[i]) + (after >= 0 ? d[order[j]][after] : 0)
      const newCost =
        d[before][order[j]] + (backward[j] - backward[i]) + (after >= 0 ? d[order[i]][after] : 0)
      if (newCost < oldCost - EPSILON) {
        return [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)]
      }
    }
  }
  return null
}

/** Prvo poboljšanje premeštanjem 1–3 uzastopne stanice (u istom ili obrnutom smeru). */
function orOptMove(d: number[][], order: number[]): number[] | null {
  const n = order.length
  const cost = (from: number, to: number) => (to < 0 ? 0 : d[from][to])

  for (let length = 1; length <= MAX_SEGMENT; length++) {
    for (let i = 1; i + length - 1 < n; i++) {
      const j = i + length - 1
      const first = order[i]
      const last = order[j]
      const before = order[i - 1]
      const after = j + 1 < n ? order[j + 1] : -1

      let inner = 0
      let innerReversed = 0
      for (let k = i; k < j; k++) {
        inner += d[order[k]][order[k + 1]]
        innerReversed += d[order[k + 1]][order[k]]
      }

      const removeGain = d[before][first] + cost(last, after) - cost(before, after)

      for (let p = 0; p < n; p++) {
        if (p >= i - 1 && p <= j) continue
        const a = order[p]
        const b = p + 1 < n ? order[p + 1] : -1
        const base = cost(a, b)

        const forwardAdd = d[a][first] + cost(last, b) - base
        const reversedAdd = d[a][last] + (innerReversed - inner) + cost(first, b) - base
        const reversed = reversedAdd < forwardAdd - EPSILON
        const add = reversed ? reversedAdd : forwardAdd

        if (add - removeGain < -EPSILON) {
          const segment = order.slice(i, j + 1)
          if (reversed) segment.reverse()
          const rest = [...order.slice(0, i), ...order.slice(j + 1)]
          const insertAt = p < i ? p + 1 : p - length + 1
          return [...rest.slice(0, insertAt), ...segment, ...rest.slice(insertAt)]
        }
      }
    }
  }
  return null
}

/**
 * Redosled čvorova matrice, uvek počinje sa 0 (početna tačka).
 * Za 0–2 čvora nema šta da se računa. timeBudgetMs ograničava poboljšavanje.
 */
export function solveOpenPath(matrix: Matrix, timeBudgetMs = TIME_BUDGET_MS): number[] {
  const n = matrix.length
  if (n <= 2) return Array.from({ length: n }, (_, index) => index)

  const d = sanitize(matrix)
  let order = nearestNeighborPath(d)
  const deadline = performance.now() + timeBudgetMs

  for (let moves = 0; moves < MAX_MOVES && performance.now() < deadline; moves++) {
    const next = twoOptMove(d, order) ?? orOptMove(d, order)
    if (!next) break
    order = next
  }
  return order
}
