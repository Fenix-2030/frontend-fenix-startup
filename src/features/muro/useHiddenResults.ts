import { useCallback, useState } from 'react'

/** Prefijo de la marca en `sessionStorage`; solo guarda "1" (un flag), nunca datos ni tokens. */
const KEY_PREFIX = 'fenix.muro.franja-oculta'

function storageKey(userId: string, matchId: string): string {
  return `${KEY_PREFIX}:${userId}:${matchId}`
}

function readFlag(userId: string | null, matchId: string): boolean {
  if (userId === null) return false
  try {
    return window.sessionStorage.getItem(storageKey(userId, matchId)) === '1'
  } catch {
    // Sin sessionStorage (modo privado, cuota): solo vale lo que se ocultó en memoria.
    return false
  }
}

function writeFlag(userId: string | null, matchId: string): void {
  if (userId === null) return
  try {
    window.sessionStorage.setItem(storageKey(userId, matchId), '1')
  } catch {
    // Sin sessionStorage queda oculta hasta recargar la página.
  }
}

/**
 * SCRUM-205 (UX 10795, AC-2.6) · Partidos cuya franja "Falta el resultado" el usuario ocultó con
 * "Ahora no". Vale solo para la sesión del navegador (`sessionStorage`, por usuario y partido): en
 * una sesión nueva vuelve a aparecer, para que el resultado no se olvide.
 */
export function useHiddenResults(userId: string | null) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set())

  const isHidden = useCallback(
    (matchId: string) => hidden.has(matchId) || readFlag(userId, matchId),
    [hidden, userId],
  )

  const hide = useCallback(
    (matchId: string) => {
      writeFlag(userId, matchId)
      setHidden((current) => new Set(current).add(matchId))
    },
    [userId],
  )

  return { isHidden, hide }
}
