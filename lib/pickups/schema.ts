import { z } from 'zod'

// Provera ulaza za odvoze i rutu (Route Handlers i forme). Sve što stigne iz
// browsera se proverava.

export const SKIP_NOTE_MAX = 500
export const PICKUP_NOTE_MAX = 500

const coordinates = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
})

export const optimizeInputSchema = z.object({
  start: coordinates.extend({ source: z.enum(['gps', 'last_known', 'default']) }),
  mode: z.enum(['auto', 'manual']),
})

export type OptimizeInput = z.input<typeof optimizeInputSchema>
export type OptimizeRequest = z.output<typeof optimizeInputSchema>

/** Tačke za liniju rute: 2–100, [lat, lng]. Granice proverava Route Handler. */
export const routeLineSchema = z.object({
  points: z
    .array(z.tuple([z.number().finite(), z.number().finite()]))
    .min(2)
    .max(100),
})
