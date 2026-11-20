/**
 * SCRUM-234 · ¿Este usuario vio el panel del capitán la última vez que abrió el muro en este
 * dispositivo? Mientras cargan los equipos, el muro reserva el alto del panel si la respuesta es
 * sí, para que al llegar los datos no empuje el composer ni el feed (CLS), igual que hace
 * `nextMatchMemory` con "Tu próximo partido". Solo se guarda una de dos palabras por usuario.
 * Sin dato (primera visita) se asume que sí: es el caso que más salto provocaría.
 */
export type PanelShape = 'panel' | 'sin'

const KEY_PREFIX = 'fenix.muro.panel:'

export function readPanelShape(userId: string | null): PanelShape {
  if (userId === null) return 'panel'
  try {
    return window.localStorage.getItem(KEY_PREFIX + userId) === 'sin' ? 'sin' : 'panel'
  } catch {
    return 'panel'
  }
}

export function writePanelShape(userId: string | null, shape: PanelShape): void {
  if (userId === null) return
  try {
    window.localStorage.setItem(KEY_PREFIX + userId, shape)
  } catch {
    // Sin almacenamiento la próxima visita vuelve a reservar el alto del panel.
  }
}
