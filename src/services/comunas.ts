import { apiGet } from './api'

/** Comuna del catálogo (SCRUM-45). Formato wire: `{ id, nombre }`. */
export interface Comuna {
  id: string
  nombre: string
}

interface ComunasEnvelope {
  status: 'success'
  data: { comunas: Comuna[] }
}

/** Máximo de comunas por usuario/equipo (contrato SCRUM-45: 1..5). */
export const COMUNAS_MAX = 5
export const COMUNAS_COUNT_ERROR = 'Elige entre 1 y 5 comunas'

// Caché en memoria a nivel de módulo: el catálogo es fijo y vale para toda la sesión.
let cache: Comuna[] | null = null
let inflight: Promise<Comuna[]> | null = null

/** Catálogo ya cargado (o null): permite pintar sin estado de carga si está en caché. */
export function getCachedComunas(): Comuna[] | null {
  return cache
}

/**
 * GET /api/comunas (público). Pedidos concurrentes comparten la misma promesa;
 * un fallo no queda cacheado (se puede reintentar).
 */
export function getComunas(): Promise<Comuna[]> {
  if (cache !== null) {
    return Promise.resolve(cache)
  }
  if (inflight === null) {
    inflight = apiGet<ComunasEnvelope>('/api/comunas')
      .then((envelope) => {
        cache = envelope.data.comunas
        return cache
      })
      .finally(() => {
        inflight = null
      })
  }
  return inflight
}

/** Solo para tests: vacía la caché del módulo. */
export function resetComunasCache(): void {
  cache = null
  inflight = null
}

/** Minúsculas y sin tildes/diéresis/ñ ("Ñuñoa" → "nunoa") para filtrar. */
export function normalizeComunaText(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

/** true si ambos conjuntos de ids son iguales (sin importar el orden). */
export function sameComunaIds(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) {
    return false
  }
  const set = new Set(a)
  return b.every((id) => set.has(id))
}
