import { formatErrorMessage } from '../utils/format'

/** Error de validación por campo, tal como lo serializa el BE (envelope de error). */
export interface ApiFieldError {
  field: string
  message: string
}

export class ApiError extends Error {
  readonly status?: number
  readonly errors: readonly ApiFieldError[]

  constructor(message: string, status?: number, errors: readonly ApiFieldError[] = []) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.errors = errors
  }
}

interface ApiErrorBody {
  message?: unknown
  errors?: unknown
}

export function getApiBaseUrl(): string {
  const base = import.meta.env.VITE_API_URL?.trim()
  if (!base) {
    throw new ApiError('VITE_API_URL no está configurada.')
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

async function parseErrorBody(response: Response): Promise<{ message: string; errors: ApiFieldError[] }> {
  try {
    const body = (await response.json()) as ApiErrorBody
    const message =
      typeof body?.message === 'string' && body.message.trim() !== ''
        ? body.message
        : `Petición fallida: ${response.status} ${response.statusText}`
    const errors = Array.isArray(body?.errors) ? body.errors.filter(isApiFieldError) : []
    return { message, errors }
  } catch {
    // cuerpo no JSON o vacío: se usa el fallback con status
  }
  return { message: `Petición fallida: ${response.status} ${response.statusText}`, errors: [] }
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
  } catch (error) {
    throw new ApiError(formatErrorMessage(error))
  }
}

export interface ApiRequestOptions {
  signal?: AbortSignal
  /** 'include' para llamadas auth: el refresh viaja en cookie httpOnly. */
  credentials?: RequestCredentials
  /** Access token JWT en memoria: se envía como `Authorization: Bearer <token>`. */
  authToken?: string
}

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE'

async function apiRequest<T>(
  method: HttpMethod,
  path: string,
  body: unknown,
  options: ApiRequestOptions,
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
    throw new ApiError(formatErrorMessage(error))
  }

  if (!response.ok) {
    const { message, errors } = await parseErrorBody(response)
    throw new ApiError(message, response.status, errors)
  }

  return parseSuccessBody<T>(response)
}

export function apiGet<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  return apiRequest<T>('GET', path, undefined, options)
}

export function apiPost<T>(path: string, body?: unknown, options: ApiRequestOptions = {}): Promise<T> {
  return apiRequest<T>('POST', path, body, options)
}

export function apiPatch<T>(path: string, body: unknown, options: ApiRequestOptions = {}): Promise<T> {
  return apiRequest<T>('PATCH', path, body, options)
}

export function apiDelete<T = void>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  return apiRequest<T>('DELETE', path, undefined, options)
}
