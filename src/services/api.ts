import { formatErrorMessage } from '../utils/format'

export class ApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export function getApiBaseUrl(): string {
  const base = import.meta.env.VITE_API_URL?.trim()
  if (!base) {
    throw new ApiError('VITE_API_URL no está configurada.')
  }
  return base.replace(/\/+$/, '')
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
    throw new ApiError(formatErrorMessage(error))
  }

  if (!response.ok) {
    throw new ApiError(`Petición fallida: ${response.status} ${response.statusText}`, response.status)
  }

  try {
    return (await response.json()) as T
  } catch (error) {
    throw new ApiError(formatErrorMessage(error))
  }
}
