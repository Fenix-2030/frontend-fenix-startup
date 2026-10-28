import { apiGet, apiPut } from './api'
import type { User } from './auth'
import type { Comuna } from './comunas'

/** Usuario autenticado según GET /api/users/me (SCRUM-45): siempre trae `comunas`. */
export interface Me extends User {
  comunas: Comuna[]
}

interface MeEnvelope {
  status: 'success'
  data: { user: Me }
}

/** GET /api/users/me → `{ user: { id, email, nombre, createdAt, comunas } }`. */
export async function getMe(accessToken: string, signal?: AbortSignal): Promise<Me> {
  const envelope = await apiGet<MeEnvelope>('/api/users/me', { authToken: accessToken, signal })
  return envelope.data.user
}

/** PUT /api/users/me/comunas `{ comunaIds }` (1..5, reemplaza) → mismo shape que GET /me. */
export async function updateMyComunas(accessToken: string, comunaIds: string[]): Promise<Me> {
  const envelope = await apiPut<MeEnvelope>('/api/users/me/comunas', { comunaIds }, { authToken: accessToken })
  return envelope.data.user
}
