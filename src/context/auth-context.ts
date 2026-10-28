import { createContext, useContext } from 'react'
import type { RegisterPayload, User } from '../services/auth'

export type AuthStatus = 'loading' | 'ready'

export interface AuthContextValue {
  /** null = anónimo. El accessToken vive SOLO en memoria (nunca storage). */
  user: User | null
  accessToken: string | null
  /** 'loading' mientras corre el refresh silencioso del boot. */
  status: AuthStatus
  login: (email: string, password: string) => Promise<void>
  register: (payload: RegisterPayload) => Promise<void>
  /** SCRUM-14: entra (o crea la cuenta) con el ID token de Google. */
  loginWithGoogle: (credential: string) => Promise<{ isNewUser: boolean }>
  logout: () => Promise<void>
  /** Reemplaza el user en memoria (p. ej. tras GET /users/me o al guardar las comunas). */
  updateUser: (user: User) => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (value === null) {
    throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  }
  return value
}
