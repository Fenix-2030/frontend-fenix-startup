/**
 * SCRUM-126 · "una vez por desafío" (SPEC SCRUM-78 §9.3): sin "leído" en el backend, la
 * revelación versus se recuerda por dispositivo en `localStorage`, con una clave por
 * partido. Si el almacenamiento no está disponible (modo privado, cuota), se vuelve a jugar.
 */

const KEY_PREFIX = 'fenix:versus-visto:'

/** true si la revelación de este desafío ya se jugó en este dispositivo. */
export function wasRevealSeen(matchId: string): boolean {
  try {
    return window.localStorage.getItem(KEY_PREFIX + matchId) === '1'
  } catch {
    return false
  }
}

/** Marca la revelación de este desafío como jugada (falla en silencio). */
export function markRevealSeen(matchId: string): void {
  try {
    window.localStorage.setItem(KEY_PREFIX + matchId, '1')
  } catch {
    // Sin almacenamiento: la revelación se volverá a jugar; no es un error para el usuario.
  }
}
