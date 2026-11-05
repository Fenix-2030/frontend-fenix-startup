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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [accessToken, setAccessToken] = useState<string | null>(null)
  const [status, setStatus] = useState<AuthStatus>('loading')

  // FE-05: refresh silencioso al montar; sin cookie → anónimo sin error visible.
  // SCRUM-51: el refresh devuelve solo el accessToken, así que se pide el perfil
  // (GET /users/me) ANTES de marcar 'ready': si no, la Home saludaba "Hola, usuario"
  // a todo el que recargaba. Si /me falla, la sesión sigue válida con el token.
  useEffect(() => {
    refreshRequest()
      .then(async ({ accessToken: token }) => {
        setAccessToken(token)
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
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const data = await loginRequest({ email, password })
    setUser(data.user)
    setAccessToken(data.accessToken)
  }, [])

  const loginWithGoogle = useCallback(async (credential: string) => {
    const data = await loginWithGoogleRequest(credential)
    setUser(data.user)
    setAccessToken(data.accessToken)
    return { isNewUser: data.isNewUser }
  }, [])

  const register = useCallback(async (payload: RegisterPayload) => {
    const data = await registerRequest(payload)
    setUser(data.user)
    setAccessToken(data.accessToken)
  }, [])

  const logout = useCallback(async () => {
    try {
      await logoutRequest()
    } catch {
      // El logout es idempotente en el BE: ante un fallo de red se limpia el estado local igual.
    }
    resetSelectorMemory() // SCRUM-118: la memoria del selector no pasa a la próxima sesión.
    setUser(null)
    setAccessToken(null)
  }, [])

  const updateUser = useCallback((next: User) => {
    setUser(next)
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({ user, accessToken, status, login, loginWithGoogle, register, logout, updateUser }),
    [user, accessToken, status, login, loginWithGoogle, register, logout, updateUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
