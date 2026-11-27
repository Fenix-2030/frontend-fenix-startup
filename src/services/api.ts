import { expireSession, refreshSessionAccessToken } from './session'

/** Error de validación por campo, tal como lo serializa el BE (envelope de error). */
export interface ApiFieldError {
  field: string
  message: string
  /** Código de máquina opcional (p. ej. `OFFENSIVE_CONTENT` del muro, SCRUM-169). */
  code?: string
}

/**
 * Origen del error:
 * - `http`: el servidor respondió con un status no-ok.
 * - `network`: fetch rechazó (sin conexión, DNS, CORS, servidor caído). `status` es 0.
 * - `parse`: respuesta exitosa con un body que no es JSON válido.
 * - `config`: falta configuración del cliente (p. ej. VITE_API_URL).
 */
export type ApiErrorKind = 'http' | 'network' | 'parse' | 'config'

/** Mensaje fijo para fallos de red: nunca se muestra el texto crudo del navegador. */
export const NETWORK_ERROR_MESSAGE = 'No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.'

/** Mensaje para respuestas que no son JSON válido (p. ej. HTML de un proxy). */
export const INVALID_RESPONSE_MESSAGE = 'El servidor respondió con un formato inesperado. Intenta de nuevo en unos minutos.'

/** Mensaje para errores HTTP sin `message` legible en el body (p. ej. un 502 HTML del proxy). */
export function httpErrorMessage(status: number): string {
  return `El servidor no respondió correctamente (código ${status}). Intenta de nuevo en unos minutos.`
}

export class ApiError extends Error {
  readonly status?: number
  readonly errors: readonly ApiFieldError[]
  readonly kind: ApiErrorKind
  /** Código de máquina del error (p. ej. `MATCH_NOT_FINISHED`, SCRUM-198), si el BE lo envía. */
  readonly code?: string

  constructor(
    message: string,
    status?: number,
    errors: readonly ApiFieldError[] = [],
    kind: ApiErrorKind = 'http',
    code?: string,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.errors = errors
    this.kind = kind
    this.code = code
  }

  /** true si el error es un fallo de red (fetch rechazó), no una respuesta del servidor. */
  get isNetworkError(): boolean {
    return this.kind === 'network'
  }
}

interface ApiErrorBody {
  message?: unknown
  errors?: unknown
  code?: unknown
}

export function getApiBaseUrl(): string {
  const base = import.meta.env.VITE_API_URL?.trim()
  if (!base) {
    throw new ApiError('VITE_API_URL no está configurada.', undefined, [], 'config')
  }
  return base.replace(/\/+$/, '')
}

function isAbortError(error: unknown): error is DOMException {
  return error instanceof DOMException && error.name === 'AbortError'
}

function isApiFieldError(value: unknown): value is ApiFieldError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { field?: unknown }).field === 'string' &&
    typeof (value as { message?: unknown }).message === 'string'
  )
}

async function parseErrorBody(
  response: Response,
): Promise<{ message: string; errors: ApiFieldError[]; code?: string }> {
  const fallback = httpErrorMessage(response.status)
  try {
    const body = (await response.json()) as ApiErrorBody
    const message =
      typeof body?.message === 'string' && body.message.trim() !== '' ? body.message : fallback
    const errors = Array.isArray(body?.errors) ? body.errors.filter(isApiFieldError) : []
    // El código viaja en el body o, como en el muro (SCRUM-169), dentro de `errors[]`.
    const code =
      typeof body?.code === 'string' && body.code !== '' ? body.code : errors.find((item) => item.code)?.code
    return { message, errors, code }
  } catch {
    // Cuerpo no JSON o vacío (p. ej. 502 HTML de un proxy): mensaje amigable con el código.
  }
  return { message: fallback, errors: [] }
}

async function parseSuccessBody<T>(response: Response): Promise<T> {
  // 204 No Content (o 200 con body vacío) no tiene JSON que parsear.
  if (response.status === 204) {
    return undefined as T
  }

  const text = await response.text()
  if (!text) {
    return undefined as T
  }

  try {
    return JSON.parse(text) as T
  } catch {
    // El SyntaxError del parser está en inglés: no se expone al usuario.
    throw new ApiError(INVALID_RESPONSE_MESSAGE, response.status, [], 'parse')
  }
}

export interface ApiRequestOptions {
  signal?: AbortSignal
  /** 'include' para llamadas auth: el refresh viaja en cookie httpOnly. */
  credentials?: RequestCredentials
  /** Access token JWT en memoria: se envía como `Authorization: Bearer <token>`. */
  authToken?: string
}

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

function isAuthEndpoint(path: string): boolean {
  const pathname = `/${path}`.replace(/^\/+/, '/').split(/[?#]/, 1)[0]
  return pathname === '/api/auth' || pathname.startsWith('/api/auth/')
}

async function apiRequest<T>(
  method: HttpMethod,
  path: string,
  body: unknown,
  options: ApiRequestOptions,
  retriedAfterRefresh = false,
): Promise<T> {
  const baseUrl = getApiBaseUrl()
  const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`

  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.authToken) {
    headers['Authorization'] = `Bearer ${options.authToken}`
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }

  let response: Response
  try {
    response = await fetch(url, {
      method,
      signal: options.signal,
      credentials: options.credentials ?? 'same-origin',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (error) {
    // Un abort deliberado (unmount) no es un error de red: se re-lanza tal cual.
    if (options.signal?.aborted || isAbortError(error)) {
      throw error
    }
    // Cualquier otro rechazo de fetch (TypeError "Failed to fetch", "NetworkError when attempting
    // to fetch resource.", "Load failed" en Safari) es un fallo de red: mensaje fijo en español.
    throw new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network')
  }

  if (response.status === 401 && options.authToken && !isAuthEndpoint(path)) {
    if (retriedAfterRefresh) {
      expireSession(options.authToken)
    } else {
      const nextToken = await refreshSessionAccessToken(options.authToken).catch(() => null)
      if (nextToken !== null) {
        return apiRequest(method, path, body, { ...options, authToken: nextToken }, true)
      }
    }
  }

  if (!response.ok) {
    const { message, errors, code } = await parseErrorBody(response)
    throw new ApiError(message, response.status, errors, 'http', code)
  }

  return parseSuccessBody<T>(response)
}

export function apiGet<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  return apiRequest<T>('GET', path, undefined, options)
}

export function apiPost<T>(path: string, body?: unknown, options: ApiRequestOptions = {}): Promise<T> {
  return apiRequest<T>('POST', path, body, options)
}

export function apiPut<T>(path: string, body: unknown, options: ApiRequestOptions = {}): Promise<T> {
  return apiRequest<T>('PUT', path, body, options)
}

export function apiPatch<T>(path: string, body: unknown, options: ApiRequestOptions = {}): Promise<T> {
  return apiRequest<T>('PATCH', path, body, options)
}

export function apiDelete<T = void>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  return apiRequest<T>('DELETE', path, undefined, options)
}
