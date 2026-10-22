import type { SportToken } from '../constants/sports'
import { apiDelete, apiGet, apiPatch, apiPost } from './api'

/**
 * Servicio de canchas: consume el wire-contract congelado en SCRUM-16
 * (envelope `{status:'success', data}` / `{status:'error', message, errors?}`).
 * Todos los endpoints requieren autenticación: el accessToken viaja como
 * `Authorization: Bearer <token>` (vive SOLO en memoria, ver AuthContext).
 */

export interface VenueSummary {
  id: string
  name: string
  sports: SportToken[]
  city: string
  address: string
  photos: string[]
  lat: number | null
  lng: number | null
  createdAt: string
}

export interface VenueOwner {
  id: string
  email: string
  nombre: string
}

export interface VenueDetail extends VenueSummary {
  archived: boolean
  updatedAt: string
  owner: VenueOwner
}

export interface VenueListData {
  venues: VenueSummary[]
  total: number
  limit: number
  offset: number
}

export interface VenueCreatePayload {
  name: string
  sports: SportToken[]
  address: string
  city: string
  lat?: number
  lng?: number
  photos?: string[]
}

/** PATCH parcial: solo campos cambiados; lat/lng aceptan null para limpiar. */
export type VenueUpdatePayload = Partial<Omit<VenueCreatePayload, 'lat' | 'lng'>> & {
  lat?: number | null
  lng?: number | null
}

export interface VenueListParams {
  city?: string
  sport?: SportToken
  limit?: number
  offset?: number
}

interface VenueEnvelope<T> {
  status: 'success'
  data: T
}

const AUTH_OPTIONS = (accessToken: string) => ({ authToken: accessToken })

export async function createVenue(payload: VenueCreatePayload, accessToken: string): Promise<VenueDetail> {
  const envelope = await apiPost<VenueEnvelope<VenueDetail>>('/api/venues', payload, AUTH_OPTIONS(accessToken))
  return envelope.data
}

export async function listVenues(
  params: VenueListParams,
  accessToken: string,
  signal?: AbortSignal,
): Promise<VenueListData> {
  const query = new URLSearchParams()
  const city = params.city?.trim()
  if (city) {
    query.set('city', city)
  }
  if (params.sport) {
    query.set('sport', params.sport)
  }
  if (params.limit !== undefined) {
    query.set('limit', String(params.limit))
  }
  if (params.offset !== undefined) {
    query.set('offset', String(params.offset))
  }
  const qs = query.toString()
  const envelope = await apiGet<VenueEnvelope<VenueListData>>(
    `/api/venues${qs ? `?${qs}` : ''}`,
    { ...AUTH_OPTIONS(accessToken), signal },
  )
  return envelope.data
}

export async function getVenue(
  venueId: string,
  accessToken: string,
  signal?: AbortSignal,
): Promise<VenueDetail> {
  const envelope = await apiGet<VenueEnvelope<VenueDetail>>(`/api/venues/${encodeURIComponent(venueId)}`, {
    ...AUTH_OPTIONS(accessToken),
    signal,
  })
  return envelope.data
}

export async function updateVenue(
  venueId: string,
  payload: VenueUpdatePayload,
  accessToken: string,
): Promise<VenueDetail> {
  const envelope = await apiPatch<VenueEnvelope<VenueDetail>>(
    `/api/venues/${encodeURIComponent(venueId)}`,
    payload,
    AUTH_OPTIONS(accessToken),
  )
  return envelope.data
}

/** Soft-delete idempotente: 204 sin body. */
export async function archiveVenue(venueId: string, accessToken: string): Promise<void> {
  await apiDelete<void>(`/api/venues/${encodeURIComponent(venueId)}`, AUTH_OPTIONS(accessToken))
}
