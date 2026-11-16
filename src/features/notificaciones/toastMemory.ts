/**
 * SCRUM-196 · Avisos emergentes descartados: se recuerdan por dispositivo en `localStorage`
 * para que un aviso cerrado no vuelva en cada visita al muro (sigue sin leer en la lista).
 * Si el almacenamiento no está disponible, el aviso puede volver a salir.
 */

const KEY = 'fenix:avisos-descartados'
const MAX = 50

function read(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : []
  } catch {
    return []
  }
}

/** true si este aviso ya se descartó en este dispositivo. */
export function wasToastDismissed(id: string): boolean {
  return read().includes(id)
}

/** Recuerda el aviso descartado (los últimos 50; falla en silencio). */
export function markToastDismissed(id: string): void {
  try {
    const next = [...read().filter((value) => value !== id), id].slice(-MAX)
    window.localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Sin almacenamiento: el aviso puede volver a salir; no es un error para el usuario.
  }
}
