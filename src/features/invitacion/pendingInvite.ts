import { ROUTES, invitePath } from '../../constants/routes'

/**
 * SCRUM-194 · Invitación pendiente de aceptar. Quien toca "Unirme al equipo" sin sesión pasa por
 * registro o login; al volver, `/i/:token` acepta sola (AC-2). Se guarda solo el token, en
 * `sessionStorage` (misma pestaña; sobrevive al cambio entre login y registro) y vale 30 minutos.
 */
const KEY = 'fenix.invitacionPendiente'
export const PENDING_INVITE_TTL_MS = 30 * 60_000

interface Stored {
  token: string
  at: number
}

function isStored(value: unknown): value is Stored {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Stored).token === 'string' &&
    (value as Stored).token !== '' &&
    typeof (value as Stored).at === 'number'
  )
}

export function rememberPendingInvite(token: string, now: number = Date.now()): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ token, at: now }))
  } catch {
    // Sin storage (modo privado estricto): la persona vuelve al enlace y toca "Unirme" otra vez.
  }
}

export function clearPendingInvite(): void {
  try {
    window.sessionStorage.removeItem(KEY)
  } catch {
    // Sin storage no hay nada que limpiar.
  }
}

/** Token pendiente y vigente, o `null`. */
export function readPendingInvite(now: number = Date.now()): string | null {
  try {
    const stored: unknown = JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null')
    if (isStored(stored) && now - stored.at >= 0 && now - stored.at <= PENDING_INVITE_TTL_MS) {
      return stored.token
    }
  } catch {
    // Storage bloqueado o valor corrupto: se trata como "sin invitación pendiente".
  }
  return null
}

/** A dónde ir tras entrar o crear la cuenta: a la invitación pendiente o, sin ella, al muro. */
export function postAuthPath(now: number = Date.now()): string {
  const token = readPendingInvite(now)
  return token === null ? ROUTES.muro : invitePath(token)
}
