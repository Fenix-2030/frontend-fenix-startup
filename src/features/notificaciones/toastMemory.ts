/**
 * SCRUM-196 · Avisos emergentes descartados: se recuerdan en `localStorage`, con una clave por
 * usuario (dos cuentas en el mismo navegador no comparten la lista), para que un aviso cerrado
 * no vuelva en cada visita al muro (sigue sin leer en la lista). Solo se guardan ids opacos.
 * Si el almacenamiento no está disponible, el aviso puede volver a salir.
 */

const KEY_PREFIX = 'fenix:avisos-descartados:'
const MAX = 50

function keyFor(userId: string): string {
  return KEY_PREFIX + userId
}

function read(userId: string): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(keyFor(userId)) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : []
  } catch {
    return []
  }
}

/** true si este usuario ya descartó el aviso en este dispositivo. */
export function wasToastDismissed(userId: string, id: string): boolean {
  return read(userId).includes(id)
}

/** Recuerda el aviso descartado por este usuario (los últimos 50; falla en silencio). */
export function markToastDismissed(userId: string, id: string): void {
  try {
    const next = [...read(userId).filter((value) => value !== id), id].slice(-MAX)
    window.localStorage.setItem(keyFor(userId), JSON.stringify(next))
  } catch {
    // Sin almacenamiento: el aviso puede volver a salir; no es un error para el usuario.
  }
}
