import { formatErrorMessage } from '../utils/format'

export class ApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

interface ApiErrorBody {
  message?: unknown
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

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as ApiErrorBody
    if (typeof body?.message === 'string' && body.message.trim() !== '') {
      return body.message
    }
  } catch {
    // cuerpo no JSON o vacío: se usa el fallback con status
  }
  return `Petición fallida: ${response.status} ${response.statusText}`
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const baseUrl = getApiBaseUrl()
  const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`

  let response: Response
  try {
    response = await fetch(url, {
      signal,
      headers: { Accept: 'application/json' },
    })
  } catch (error) {
    // Un abort deliberado (unmount) no es un error de red: se re-lanza tal cual.
    if (signal?.aborted || isAbortError(error)) {
      throw error
    }
    throw new ApiError(formatErrorMessage(error))
  }

  if (!response.ok) {
    throw new ApiError(await parseErrorMessage(response), response.status)
  }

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
