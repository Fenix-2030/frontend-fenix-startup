type RefreshHandler = () => Promise<string>
type SessionExpiredListener = () => void

let accessToken: string | null = null
let refreshHandler: RefreshHandler | null = null
let refreshInFlight: Promise<string> | null = null
let refreshTokenInFlight: string | null = null
let sessionVersion = 0

const expiredListeners = new Set<SessionExpiredListener>()

export function setSessionAccessToken(token: string | null): void {
  if (accessToken === token) {
    return
  }

  accessToken = token
  sessionVersion += 1
}

export function registerSessionRefresh(handler: RefreshHandler): () => void {
  refreshHandler = handler
  return () => {
    if (refreshHandler === handler) {
      refreshHandler = null
    }
  }
}

export function subscribeSessionExpired(listener: SessionExpiredListener): () => void {
  expiredListeners.add(listener)
  return () => expiredListeners.delete(listener)
}

export function expireSession(expectedToken?: string): void {
  if (accessToken === null || (expectedToken !== undefined && accessToken !== expectedToken)) {
    return
  }

  setSessionAccessToken(null)
  for (const listener of expiredListeners) {
    listener()
  }
}

export function refreshSessionAccessToken(failedToken: string): Promise<string> {
  if (accessToken === null) {
    return Promise.reject(new Error('La sesión ya no está activa'))
  }

  if (accessToken !== failedToken) {
    return Promise.resolve(accessToken)
  }

  if (refreshInFlight && refreshTokenInFlight === failedToken) {
    return refreshInFlight
  }

  if (!refreshHandler) {
    expireSession(failedToken)
    return Promise.reject(new Error('No hay un mecanismo de renovación de sesión disponible'))
  }

  const versionAtStart = sessionVersion
  const handler = refreshHandler
  const refreshPromise = Promise.resolve()
    .then(handler)
    .then((nextToken) => {
      if (versionAtStart !== sessionVersion) {
        throw new Error('La sesión cambió durante la renovación')
      }
      if (!nextToken) {
        throw new Error('La renovación no devolvió un access token')
      }

      setSessionAccessToken(nextToken)
      return nextToken
    })
    .catch((error: unknown) => {
      if (versionAtStart === sessionVersion) {
        expireSession(failedToken)
      }
      throw error
    })
    .finally(() => {
      if (refreshInFlight === refreshPromise) {
        refreshInFlight = null
        refreshTokenInFlight = null
      }
    })

  refreshInFlight = refreshPromise
  refreshTokenInFlight = failedToken
  return refreshPromise
}
