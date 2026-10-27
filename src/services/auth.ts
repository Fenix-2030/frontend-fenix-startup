import { apiPost } from './api'
import type { Comuna } from './comunas'

/** Serialización REAL del User según el contrato wire (passwordHash NUNCA viaja). */
export interface User {
  id: string
  email: string
  nombre: string
  createdAt: string
  /** SCRUM-45: comunas donde juega (ordenadas). Puede faltar en sesiones restauradas por refresh. */
  comunas?: Comuna[]
}

export interface RegisterPayload {
  email: string
  password: string
  nombre: string
  /** 1..5 ids de comuna. Si no se envía, se omite la clave (nunca `null`). */
  comunaIds?: string[]
}

export interface LoginPayload {
  email: string
  password: string
}

export interface AuthData {
  user: User
  accessToken: string
}

/** SCRUM-14: respuesta de POST /api/auth/google; `isNewUser` distingue alta de ingreso. */
export interface GoogleAuthData extends AuthData {
  isNewUser: boolean
}

interface GoogleAuthEnvelope {
  status: 'success'
  data: GoogleAuthData
}

export interface RefreshData {
  accessToken: string
}

interface AuthEnvelope {
  status: 'success'
  data: AuthData
}

interface RefreshEnvelope {
  status: 'success'
  data: RefreshData
}

// El refresh viaja en cookie httpOnly: TODAS las llamadas de auth usan credentials 'include'.
// El accessToken vive SOLO en memoria (nunca localStorage/sessionStorage).
const AUTH_CREDENTIALS: RequestCredentials = 'include'

export async function register(payload: RegisterPayload): Promise<AuthData> {
  const envelope = await apiPost<AuthEnvelope>('/api/auth/register', payload, {
    credentials: AUTH_CREDENTIALS,
  })
  return envelope.data
}

export async function login(payload: LoginPayload): Promise<AuthData> {
  const envelope = await apiPost<AuthEnvelope>('/api/auth/login', payload, {
    credentials: AUTH_CREDENTIALS,
  })
  return envelope.data
}

/** SCRUM-14 · "Continuar con Google": `credential` es el ID token que entrega Google Identity Services. */
export async function loginWithGoogle(credential: string): Promise<GoogleAuthData> {
  const envelope = await apiPost<GoogleAuthEnvelope>('/api/auth/google', { credential }, {
    credentials: AUTH_CREDENTIALS,
  })
  return envelope.data
}

export async function refresh(): Promise<RefreshData> {
  const envelope = await apiPost<RefreshEnvelope>('/api/auth/refresh', undefined, {
    credentials: AUTH_CREDENTIALS,
  })
  return envelope.data
}

export async function logout(): Promise<void> {
  // 204 sin body, idempotente en el BE.
  await apiPost<void>('/api/auth/logout', undefined, {
    credentials: AUTH_CREDENTIALS,
  })
}
