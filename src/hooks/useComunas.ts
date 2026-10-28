import { useCallback, useEffect, useState } from 'react'
import { getCachedComunas, getComunas } from '../services/comunas'
import type { Comuna } from '../services/comunas'

export type ComunasState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; comunas: Comuna[] }

/**
 * Catálogo de comunas con estados de carga/error y reintento. Usa la caché de
 * módulo de `services/comunas`: si ya está cargado, arranca en 'ready' sin red.
 */
export function useComunas(): { state: ComunasState; retry: () => void } {
  const [state, setState] = useState<ComunasState>(() => {
    const cached = getCachedComunas()
    return cached !== null ? { status: 'ready', comunas: cached } : { status: 'loading' }
  })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getComunas()
      .then((comunas) => {
        if (active) {
          setState({ status: 'ready', comunas })
        }
      })
      .catch(() => {
        if (active) {
          setState({ status: 'error' })
        }
      })
    return () => {
      active = false
    }
  }, [attempt])

  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((value) => value + 1)
  }, [])

  return { state, retry }
}
