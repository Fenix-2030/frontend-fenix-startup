import { useEffect, useState } from 'react'

/**
 * `value` con `delayMs` de retraso: el primer render devuelve el valor tal cual y cada cambio se
 * entrega tras `delayMs` sin cambios nuevos (SCRUM-165: la ocupación espera 250 ms al cambiar de día).
 */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs)
    return () => window.clearTimeout(timer)
  }, [value, delayMs])
  return debounced
}
