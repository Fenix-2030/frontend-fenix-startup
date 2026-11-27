import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  login as loginRequest,
  loginWithGoogle as loginWithGoogleRequest,
  logout as logoutRequest,
  refresh as refreshRequest,
  register as registerRequest,
} from '../services/auth'
import type { RegisterPayload, User } from '../services/auth'
import { getMe } from '../services/users'
import { AuthContext } from './auth-context'
import { resetSelectorMemory } from '../features/canchas/selectorMemory'
import type { AuthContextValue, AuthStatus } from './auth-context'
import {
  registerSessionRefresh,
  setSessionAccessToken,
  subscribeSessionExpired,
} from '../services/session'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [accessToken, setAccessToken] = useState<string | null>(null)
  const [status, setStatus] = useState<AuthStatus>('loading')

  const updateAccessToken = useCallback((token: string | null) => {
    setSessionAccessToken(token)
    setAccessToken(token)
  }, [])

  // FE-05: refresh silencioso al montar; sin cookie → anónimo sin error visible.
  // SCRUM-51: el refresh devuelve solo el accessToken, así que se pide el perfil
  // (GET /users/me) ANTES de marcar 'ready': si no, la Home saludaba "Hola, usuario"
  // a todo el que recargaba. Si /me falla, la sesión sigue válida con el token.
  useEffect(() => {
    const unregisterRefresh = registerSessionRefresh(async () => {
      const { accessToken: token } = await refreshRequest()
      setAccessToken(token)
      return token
    })
    const unsubscribeExpired = subscribeSessionExpired(() => {
      resetSelectorMemory()
      setUser(null)
      setAccessToken(null)
    })

    refreshRequest()
      .then(async ({ accessToken: token }) => {
        updateAccessToken(token)
        try {
          setUser(await getMe(token))
        } catch {
          // Sin perfil: la app funciona igual (el nombre cae al genérico).
        }
      })
      .catch(() => {
        // Sin cookie / sesión expirada / red: se arranca anónimo y sin banner de error.
      })
      .finally(() => {
        setStatus('ready')
      })
    return () => {
      unregisterRefresh()
      unsubscribeExpired()
    }
  }, [updateAccessToken])

  const login = useCallback(async (email: string, password: string) => {
    const data = await loginRequest({ email, password })
    setUser(data.user)
    updateAccessToken(data.accessToken)
  }, [updateAccessToken])

  const loginWithGoogle = useCallback(async (credential: string) => {
    const data = await loginWithGoogleRequest(credential)
    setUser(data.user)
    updateAccessToken(data.accessToken)
    return { isNewUser: data.isNewUser }
  }, [updateAccessToken])

  const register = useCallback(async (payload: RegisterPayload) => {
    const data = await registerRequest(payload)
    setUser(data.user)
    updateAccessToken(data.accessToken)
  }, [updateAccessToken])

  const logout = useCallback(async () => {
    resetSelectorMemory() // SCRUM-118: la memoria del selector no pasa a la próxima sesión.
    setUser(null)
    updateAccessToken(null)
    try {
      await logoutRequest()
    } catch {
      // El logout es idempotente en el BE: ante un fallo de red se limpia el estado local igual.
    }
  }, [updateAccessToken])

  const updateUser = useCallback((next: User) => {
    setUser(next)
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({ user, accessToken, status, login, loginWithGoogle, register, logout, updateUser }),
    [user, accessToken, status, login, loginWithGoogle, register, logout, updateUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
