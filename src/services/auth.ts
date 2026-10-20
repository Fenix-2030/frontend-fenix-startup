import { apiPost } from './api'

/** Serialización REAL del User según el contrato wire (passwordHash NUNCA viaja). */
export interface User {
  id: string
  email: string
  nombre: string
  createdAt: string
}

export interface RegisterPayload {
  email: string
  password: string
  nombre: string
}

export interface LoginPayload {
  email: string
  password: string
}

export interface AuthData {
  user: User
  accessToken: string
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
