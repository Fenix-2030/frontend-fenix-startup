import { useEffect, useId, useRef, useState } from 'react'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { listRivals } from '../services/teams'
import type { RivalTeam } from '../services/teams'
import { errorMessage } from '../utils/errors'
import { ComunaChips } from './ComunaChips'
import { Spinner } from './Spinner'
import { TeamAvatar } from './TeamAvatar'
import { FIELD_ERROR_CLASS, HINT_CLASS, INPUT_CLASS, LABEL_CLASS, RADIO_CARD_CLASS, RADIO_INPUT_CLASS, buttonClass } from './ui/styles'

export const RIVALS_PAGE_SIZE = 20
export const RIVAL_SEARCH_DEBOUNCE_MS = 300
export const RIVAL_SEARCH_MIN_HINT = 'Escribe al menos 2 letras'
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
      <div className="space-y-1.5">
        <label htmlFor="rival-search" className={LABEL_CLASS}>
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
          className={INPUT_CLASS}
        />
        {tooShort ? (
          <p id={hintId} className={HINT_CLASS}>
            {RIVAL_SEARCH_MIN_HINT}
          </p>
        ) : null}
      </div>

      {!tooShort && current?.error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-cancha border-l-4 border-cono bg-superficie px-3 py-2.5 text-sm font-semibold text-cono-texto shadow-pintada"
        >
          {current.error}
          <button type="button" onClick={() => setRetryKey((value) => value + 1)} className={buttonClass('danger', { size: 'sm' })}>
            Reintentar
          </button>
        </div>
      ) : null}

      {!tooShort && current === null ? <Spinner label="Cargando rivales" /> : null}

      {!tooShort && current !== null && current.error === null && current.teams.length === 0 ? (
        <p className="rounded-cancha border-2 border-dashed border-borde bg-superficie p-4 text-center text-base text-asfalto">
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
                  className={`items-start ${RADIO_CARD_CLASS}`}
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
                    className={`mt-3 ${RADIO_INPUT_CLASS}`}
                  />
                  <span aria-hidden="true" className="shrink-0">
                    <TeamAvatar name={rival.name} sport={rival.sport} logoUrl={rival.logoUrl} className="h-10 w-10 text-base" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    {/* El ::after del label cubre toda la card: clic en cualquier parte elige el rival. */}
                    <label
                      htmlFor={inputId}
                      className="block cursor-pointer text-base font-bold break-words text-asfalto after:absolute after:inset-0 after:content-['']"
                    >
                      {rival.name}
                    </label>
                    <div id={detailId} className="space-y-1">
                      {rival === pinned ? (
                        <p className="text-sm font-semibold text-cancha">Elegido (no aparece en esta búsqueda)</p>
                      ) : null}
                      {rival.sharedComunas > 0 ? (
                        <p className="text-sm font-bold text-pasto">{sharedLabel(rival.sharedComunas)}</p>
                      ) : null}
                      {rival.comunas.length > 0 ? (
                        <ComunaChips comunas={rival.comunas} label={`Comunas de ${rival.name}`} />
                      ) : (
                        <p className={HINT_CLASS}>Sin comunas</p>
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
        <p id={errorId} role="alert" className={FIELD_ERROR_CLASS}>
          {error}
        </p>
      ) : null}

      {current !== null && current.teams.length > 0 && hasMore ? (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore || disabled}
            className={buttonClass('secondary')}
          >
            {loadingMore ? 'Cargando…' : 'Cargar más'}
          </button>
        </div>
      ) : null}
    </div>
  )
}
