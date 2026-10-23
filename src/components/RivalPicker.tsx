import { useEffect, useId, useRef, useState } from 'react'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { listRivals } from '../services/teams'
import type { RivalTeam } from '../services/teams'
import { errorMessage } from '../utils/errors'
import { ComunaChips } from './ComunaChips'
import { Spinner } from './Spinner'
import { TeamAvatar } from './TeamAvatar'

export const RIVALS_PAGE_SIZE = 20
export const RIVAL_SEARCH_DEBOUNCE_MS = 300
export const RIVAL_SEARCH_MIN_HINT = 'Escribí al menos 2 letras'
const RIVALS_LOAD_ERROR = 'No pudimos cargar los equipos rivales.'

export interface RivalPickerProps {
  accessToken: string
  teamId: string
  /** Deporte legible del equipo proponente (para el estado vacío). */
  sportLabel: string
  /** Rival elegido: se muestra (y queda marcado) aunque la búsqueda actual no lo incluya. */
  selected: RivalTeam | null
  onSelect: (rival: RivalTeam) => void
  /** El BE indicó `teamHasComunas=false`: el paso 1 debe pedir las comunas. */
  onTeamWithoutComunas: () => void
  /** Error del campo (validación del cliente o `rivalTeamId` del BE). */
  error?: string
  disabled?: boolean
}

interface RivalsResult {
  key: string
  teams: RivalTeam[]
  total: number
  nextOffset: number
  error: string | null
}

function sharedLabel(count: number): string {
  return count === 1 ? '1 comuna en común' : `${count} comunas en común`
}

/**
 * Paso "Rival" (SCRUM-32): rivales sugeridos por comunas en común (SCRUM-46),
 * buscador con debounce (~300 ms; vacío → sin `q`; 1 letra → no busca),
 * selección única con radios nativos (radiogroup accesible) y "Cargar más".
 */
export function RivalPicker({
  accessToken,
  teamId,
  sportLabel,
  selected,
  onSelect,
  onTeamWithoutComunas,
  error,
  disabled = false,
}: RivalPickerProps) {
  const logoutOn401 = useLogoutOn401()
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [retryKey, setRetryKey] = useState(0)
  const [result, setResult] = useState<RivalsResult | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const loadMoreRef = useRef<AbortController | null>(null)
  const hintId = useId()
  const errorId = useId()
  const key = `${teamId}|${search}|${retryKey}`

  const trimmed = query.trim()
  const tooShort = trimmed.length === 1

  // Debounce: solo búsquedas válidas (vacía o ≥2 letras) cambian la consulta.
  useEffect(() => {
    if (trimmed.length === 1 || trimmed === search) {
      return undefined
    }
    const timer = setTimeout(() => setSearch(trimmed), RIVAL_SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [trimmed, search])

  useEffect(() => {
    const controller = new AbortController()
    listRivals(accessToken, teamId, { q: search, limit: RIVALS_PAGE_SIZE, offset: 0 }, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) {
          return
        }
        if (!data.teamHasComunas) {
          onTeamWithoutComunas()
        }
        setResult({
          key,
          teams: data.teams,
          total: data.total,
          nextOffset: data.offset + data.teams.length,
          error: null,
        })
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || logoutOn401(err)) {
          return
        }
        setResult({ key, teams: [], total: 0, nextOffset: 0, error: errorMessage(err, RIVALS_LOAD_ERROR) })
      })
    return () => {
      controller.abort()
      loadMoreRef.current?.abort()
      loadMoreRef.current = null
      setLoadingMore(false)
    }
  }, [accessToken, teamId, search, key, logoutOn401, onTeamWithoutComunas])

  const current = result !== null && result.key === key ? result : null

  async function loadMore(): Promise<void> {
    if (current === null || loadingMore) {
      return
    }
    const controller = new AbortController()
    loadMoreRef.current = controller
    setLoadingMore(true)
    const pageKey = current.key
    try {
      const data = await listRivals(
        accessToken,
        teamId,
        { q: search, limit: RIVALS_PAGE_SIZE, offset: current.nextOffset },
        controller.signal,
      )
      if (controller.signal.aborted) {
        return
      }
      setResult((prev) =>
        prev !== null && prev.key === pageKey
          ? {
              ...prev,
              teams: [...prev.teams, ...data.teams],
              total: data.total,
              nextOffset: data.offset + data.teams.length,
            }
          : prev,
      )
    } catch (err) {
      if (controller.signal.aborted || logoutOn401(err)) {
        return
      }
      setResult((prev) =>
        prev !== null && prev.key === pageKey ? { ...prev, error: errorMessage(err, RIVALS_LOAD_ERROR) } : prev,
      )
    } finally {
      if (!controller.signal.aborted) {
        setLoadingMore(false)
      }
    }
  }

  // Con 1 letra no hay búsqueda válida: se ocultan los resultados anteriores (solo la pista).
  const results = tooShort || current === null ? [] : current.teams
  const selectedId = selected?.id ?? null
  // El elegido siempre visible: si la página/búsqueda actual no lo trae, va primero.
  const pinned = selected !== null && !results.some((rival) => rival.id === selected.id) ? selected : null
  const visible = pinned ? [pinned, ...results] : results
  const hasMore = !tooShort && current !== null && current.nextOffset < current.total

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <label htmlFor="rival-search" className="block text-sm font-medium text-gray-700">
          Buscar equipo por nombre
        </label>
        <input
          id="rival-search"
          type="search"
          autoComplete="off"
          maxLength={60}
          value={query}
          disabled={disabled}
          onChange={(event) => setQuery(event.target.value)}
          aria-describedby={tooShort ? hintId : undefined}
          placeholder="Ej.: Los Pumas"
          className="h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-base text-gray-900 placeholder:text-gray-400 focus:border-indigo-600 focus:outline-2 focus:outline-indigo-600 disabled:bg-gray-100"
        />
        {tooShort ? (
          <p id={hintId} className="text-sm text-gray-500">
            {RIVAL_SEARCH_MIN_HINT}
          </p>
        ) : null}
      </div>

      {!tooShort && current?.error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
        >
          {current.error}
          <button
            type="button"
            onClick={() => setRetryKey((value) => value + 1)}
            className="h-11 rounded-md border border-red-300 bg-white px-3 font-medium text-red-600 hover:bg-red-100"
          >
            Reintentar
          </button>
        </div>
      ) : null}

      {!tooShort && current === null ? <Spinner label="Cargando rivales" /> : null}

      {!tooShort && current !== null && current.error === null && current.teams.length === 0 ? (
        <p className="rounded-md border border-gray-200 bg-gray-50 p-4 text-center text-sm text-gray-700">
          {search === ''
            ? `No encontramos equipos de ${sportLabel} para proponer`
            : `No encontramos equipos de ${sportLabel} con “${search}”`}
        </p>
      ) : null}

      {visible.length > 0 ? (
        <fieldset aria-describedby={error ? errorId : undefined}>
          <legend className="sr-only">Equipo rival</legend>
          <ul className="space-y-2">
            {visible.map((rival) => {
              const inputId = `rival-option-${rival.id}`
              const detailId = `rival-detail-${rival.id}`
              return (
                <li
                  key={rival.id}
                  className="relative flex items-start gap-3 rounded-lg border border-gray-200 bg-white p-3 hover:bg-gray-50 has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-indigo-600"
                >
                  <input
                    id={inputId}
                    type="radio"
                    name="rival"
                    value={rival.id}
                    checked={selectedId === rival.id}
                    onChange={() => onSelect(rival)}
                    disabled={disabled}
                    aria-describedby={detailId}
                    className="relative z-10 mt-3 h-5 w-5 shrink-0 accent-indigo-600 focus:outline-none"
                  />
                  <span aria-hidden="true" className="shrink-0">
                    <TeamAvatar name={rival.name} sport={rival.sport} logoUrl={rival.logoUrl} className="h-10 w-10 text-base" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    {/* El ::after del label cubre toda la card: clic en cualquier parte elige el rival. */}
                    <label
                      htmlFor={inputId}
                      className="block cursor-pointer font-semibold break-words text-gray-900 after:absolute after:inset-0 after:content-['']"
                    >
                      {rival.name}
                    </label>
                    <div id={detailId} className="space-y-1">
                      {rival === pinned ? (
                        <p className="text-sm font-medium text-indigo-700">Elegido (no aparece en esta búsqueda)</p>
                      ) : null}
                      {rival.sharedComunas > 0 ? (
                        <p className="text-sm font-medium text-indigo-700">{sharedLabel(rival.sharedComunas)}</p>
                      ) : null}
                      {rival.comunas.length > 0 ? (
                        <ComunaChips comunas={rival.comunas} label={`Comunas de ${rival.name}`} />
                      ) : (
                        <p className="text-sm text-gray-500">Sin comunas</p>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </fieldset>
      ) : null}

      {error ? (
        <p id={errorId} role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : null}

      {current !== null && current.teams.length > 0 && hasMore ? (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore || disabled}
            className="h-11 rounded-md border border-gray-300 bg-white px-6 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
          >
            {loadingMore ? 'Cargando…' : 'Cargar más'}
          </button>
        </div>
      ) : null}
    </div>
  )
}
