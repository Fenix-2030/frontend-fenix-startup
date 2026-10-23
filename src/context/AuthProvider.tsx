import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  login as loginRequest,
  logout as logoutRequest,
  refresh as refreshRequest,
  register as registerRequest,
} from '../services/auth'
import type { RegisterPayload, User } from '../services/auth'
import { AuthContext } from './auth-context'
import type { AuthContextValue, AuthStatus } from './auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [accessToken, setAccessToken] = useState<string | null>(null)
  const [status, setStatus] = useState<AuthStatus>('loading')

  // FE-05: refresh silencioso al montar. El refresh devuelve solo el accessToken:
  // si hay cookie válida la sesión queda restaurada; sin cookie → anónimo sin error visible.
  useEffect(() => {
    refreshRequest()
      .then(({ accessToken: token }) => {
        setAccessToken(token)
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
    setUser(null)
    setAccessToken(null)
  }, [])

  const updateUser = useCallback((next: User) => {
    setUser(next)
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({ user, accessToken, status, login, register, logout, updateUser }),
    [user, accessToken, status, login, register, logout, updateUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
