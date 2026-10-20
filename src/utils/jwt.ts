/**
 * Decodificación SOLO de lectura del subject de un JWT (sin verificar firma:
 * la verificación la hace el BE). Se usa para identificar al usuario actual
 * cuando la sesión se restauró por refresh (boot con cookie válida), donde
 * AuthContext tiene accessToken pero `user` aún es null.
 * El claim `sub` del access token es el userId (backend requireAuth: req.user.userId).
 */
export function decodeJwtSubject(token: string): string | null {
  try {
    const payload = token.split('.')[1]
    if (!payload) {
      return null
    }
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const claims = JSON.parse(atob(base64)) as { sub?: unknown }
    return typeof claims.sub === 'string' ? claims.sub : null
  } catch {
    return null
  }
}
