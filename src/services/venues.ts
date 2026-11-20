import type { FootballFormat } from '../constants/formats'
import type { SportToken } from '../constants/sports'
import { apiDelete, apiGet, apiPatch, apiPost } from './api'
import type { Comuna } from './comunas'
import { OCCUPANCY_DAYS } from '../constants/occupancy'
import type { OccupancyBlock } from '../constants/occupancy'

/**
 * Servicio de canchas: consume el wire-contract congelado en SCRUM-16
 * (envelope `{status:'success', data}` / `{status:'error', message, errors?}`).
 * Todos los endpoints requieren autenticación: el accessToken viaja como
 * `Authorization: Bearer <token>` (vive SOLO en memoria, ver AuthContext).
 */

/**
 * SCRUM-223 · Precio de la cancha (CONTRATO de gestión deportiva §2). Montos en pesos chilenos.
 * `format` y `note` solo existen si hay precio.
 */
export interface VenuePrice {
  /** Entero CLP, de 1 a 1.000.000. */
  perHour: number
  format: FootballFormat | null
  /** 1 a 80 caracteres. */
  note: string | null
}

/**
 * `price` en POST/PATCH: `null` quita el precio; en el objeto, `format` y `note` son opcionales
 * (se omiten si no hay valor).
 */
export type VenuePricePayload = { perHour: number; format?: FootballFormat; note?: string } | null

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
  /**
   * SCRUM-47: comuna de la cancha (`null` en canchas anteriores a la feature).
   * Opcional porque el BE previo a SCRUM-47 no la serializa.
   */
  comuna?: Comuna | null
  /**
   * SCRUM-47: solo en el listado con `forTeamId` — true si la cancha está en una
   * comuna del equipo. Opcional: un BE sin SCRUM-47 no lo envía.
   */
  inTeamComunas?: boolean
  /**
   * SCRUM-223: precio de la cancha (`null` = sin precio). Opcional porque un backend anterior a
   * SCRUM-216 no lo serializa. Léelo siempre con `toVenuePrice` (features/canchas/precio.ts).
   */
  price?: VenuePrice | null
}

/**
 * SCRUM-94: el backend ya no envía `email` del dueño (PII de un tercero). La UI
 * solo usa `id` (¿soy el dueño?) y `nombre` ("Publicada por ...").
 */
export interface VenueOwner {
  id: string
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
  /** SCRUM-47: obligatoria en el alta (el BE previo la ignora). */
  comunaId?: string
  /** SCRUM-223: precio (`null` lo quita). Solo el dueño, como el resto de la edición. */
  price?: VenuePricePayload
}

/** PATCH parcial: solo campos cambiados; lat/lng aceptan null para limpiar. */
export type VenueUpdatePayload = Partial<Omit<VenueCreatePayload, 'lat' | 'lng'>> & {
  lat?: number | null
  lng?: number | null
}

export interface VenueListParams {
  city?: string
  sport?: SportToken
  /** SCRUM-47: ordena primero las canchas en las comunas de este equipo. */
  forTeamId?: string
  /** SCRUM-76: solo canchas de esta comuna (id del catálogo). Combina con `forTeamId`. */
  comunaId?: string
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
  if (params.forTeamId) {
    query.set('forTeamId', params.forTeamId)
  }
  if (params.comunaId) {
    query.set('comunaId', params.comunaId)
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

/**
 * SCRUM-24: ocupación de la cancha (solo partidos confirmados, ordenados por
 * `startAt`, sin datos de equipos). `from` es la fecha en Chile; `days` de 1 a 14.
 */
export interface VenueOccupancy {
  venueId: string
  from: string
  days: number
  blocks: OccupancyBlock[]
}

export interface VenueOccupancyParams {
  /** Fecha "YYYY-MM-DD" en America/Santiago. */
  from: string
  /** Default 2: un bloque que empieza a las 23:00 entra en el día siguiente. */
  days?: number
}

/** GET /api/venues/:venueId/occupancy?from=&days= → bloques ocupados (ISO UTC). */
export async function getVenueOccupancy(
  accessToken: string,
  venueId: string,
  { from, days = OCCUPANCY_DAYS }: VenueOccupancyParams,
  signal?: AbortSignal,
): Promise<VenueOccupancy> {
  const query = new URLSearchParams({ from, days: String(days) })
  const envelope = await apiGet<VenueEnvelope<VenueOccupancy>>(
    `/api/venues/${encodeURIComponent(venueId)}/occupancy?${query.toString()}`,
    { ...AUTH_OPTIONS(accessToken), signal },
  )
  return envelope.data
}
