/**
 * SCRUM-206 (AC-3) · Forma que tuvo "Tu próximo partido" la última vez que este usuario abrió el
 * muro en este dispositivo: con partido (tarjeta versus) o sin partido. Mientras carga
 * `GET /api/matches`, el bloque se pinta con la geometría de esa forma para que la respuesta no
 * empuje el muro (CLS). Solo se guarda una de dos palabras por usuario, nunca datos del partido.
 * Sin dato (primera visita) se asume la tarjeta versus, que es la que más salto provoca.
 */
export type NextMatchShape = 'versus' | 'vacio'

const KEY_PREFIX = 'fenix.muro.proximo:'

function keyFor(userId: string): string {
  return KEY_PREFIX + userId
}

/** Forma esperada para este usuario; `versus` si no hay dato o no hay almacenamiento. */
export function readNextMatchShape(userId: string | null): NextMatchShape {
  if (userId === null) return 'versus'
  try {
    return window.localStorage.getItem(keyFor(userId)) === 'vacio' ? 'vacio' : 'versus'
  } catch {
    return 'versus'
  }
}

/** Recuerda la forma que terminó teniendo el bloque (falla en silencio). */
export function writeNextMatchShape(userId: string | null, shape: NextMatchShape): void {
  if (userId === null) return
  try {
    window.localStorage.setItem(keyFor(userId), shape)
  } catch {
    // Sin almacenamiento la próxima visita vuelve a asumir la tarjeta versus.
  }
}
