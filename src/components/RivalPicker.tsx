import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { listRivals } from '../services/teams'
import type { RivalTeam } from '../services/teams'
import { errorMessage } from '../utils/errors'
import { Escudo } from '../features/desafios/Escudo'
import { NO_COMUNAS_TEXT, noRivalsText } from '../features/desafios/lanzar'

export const RIVALS_PAGE_SIZE = 20
export const RIVAL_SEARCH_DEBOUNCE_MS = 300
export const RIVAL_SEARCH_MIN_HINT = 'Escribe al menos 2 letras'
/** Sugeridos por comunas en común antes de "Ver todos" (SPEC SCRUM-78 §1). */
export const SUGGESTED_RIVALS = 3
const RIVALS_LOAD_ERROR = 'No pudimos cargar los equipos rivales.'

export interface RivalPickerProps {
  accessToken: string
  teamId: string
  /** Deporte legible del equipo proponente (para el estado vacío). */
  sportLabel: string
  /** Rival elegido: se muestra (y queda marcado) aunque la búsqueda actual no lo incluya. */
  selected: RivalTeam | null
  onSelect: (rival: RivalTeam) => void
  /** "Agregar comunas" (sin comunas o sin rivales cerca): abre el formulario de comunas. */
  onAddComunas: () => void
  /** Error del campo (validación del cliente o `rivalTeamId` del BE). */
  error?: string
  disabled?: boolean
  /** SCRUM-235: ficha del rival elegido (historial, aviso); va dentro de su tarjeta. */
  ficha?: ReactNode
  /** SCRUM-240: la primera carga terminó (con rivales o con error). */
  onSettled?: () => void
}

interface RivalsResult {
  key: string
  teams: RivalTeam[]
  total: number
  nextOffset: number
  teamHasComunas: boolean
  error: string | null
}

function sharedLabel(count: number): string {
  return count === 1 ? '1 comuna en común' : `${count} comunas en común`
}

/**
 * Paso "Rival" (SCRUM-32, re-vestido en Pizarra por SCRUM-80): 3 sugeridos por comunas en común
 * (SCRUM-46) y "Ver todos" con buscador (debounce ~300 ms; vacío → sin `q`; 1 letra → no busca),
 * selección única con radios nativos (radiogroup accesible) y "Cargar más". Sugeridos y lista
 * salen de la misma petición.
 */
export function RivalPicker({
  accessToken,
  teamId,
  sportLabel,
  selected,
  onSelect,
  onAddComunas,
  error,
  disabled = false,
  ficha,
  onSettled,
}: RivalPickerProps) {
  const logoutOn401 = useLogoutOn401()
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [retryKey, setRetryKey] = useState(0)
  const [result, setResult] = useState<RivalsResult | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [showAll, setShowAll] = useState(false)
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
        setResult({
          key,
          teams: data.teams,
          total: data.total,
          nextOffset: data.offset + data.teams.length,
          teamHasComunas: data.teamHasComunas,
          error: null,
        })
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || logoutOn401(err)) {
          return
        }
        setResult({
          key,
          teams: [],
          total: 0,
          nextOffset: 0,
          teamHasComunas: true,
          error: errorMessage(err, RIVALS_LOAD_ERROR),
        })
      })
    return () => {
      controller.abort()
      loadMoreRef.current?.abort()
      loadMoreRef.current = null
      setLoadingMore(false)
    }
  }, [accessToken, teamId, search, key, logoutOn401])

  const current = result !== null && result.key === key ? result : null
  // SCRUM-240: la página única espera a que la lista esté resuelta (con datos o con error) para
  // pintar lo que va debajo, así nada se corre al llegar la respuesta.
  const settled = current !== null
  useEffect(() => {
    if (settled) onSettled?.()
  }, [settled, onSettled])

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
  // Sugeridos: los primeros con comunas en común (el BE los ordena primero).
  const suggested = results.filter((rival) => rival.sharedComunas > 0).slice(0, SUGGESTED_RIVALS)
  const listed = showAll ? results : suggested
  const selectedId = selected?.id ?? null
  // El elegido siempre visible: si la página/búsqueda actual no lo trae, va primero.
  const pinned = selected !== null && !listed.some((rival) => rival.id === selected.id) ? selected : null
  const visible = pinned ? [pinned, ...listed] : listed
  const hasMore = showAll && !tooShort && current !== null && current.nextOffset < current.total
  const ready = !tooShort && current !== null && current.error === null
  const noComunas = ready && !current.teamHasComunas

  const verTodos = (
    <button type="button" className="pzl-link" onClick={() => setShowAll(true)}>
      Ver todos
    </button>
  )
  const addComunas = (
    <button type="button" className="pzl-link" onClick={onAddComunas}>
      Agregar comunas
    </button>
  )

  return (
    <div className="pzl-panel">
      {showAll ? (
        <div className="pzl-field">
          <label htmlFor="rival-search" className="pzc-label">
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
            className="pzl-input"
          />
          {tooShort ? (
            <p id={hintId} className="pzc-muted">
              {RIVAL_SEARCH_MIN_HINT}
            </p>
          ) : null}
        </div>
      ) : null}

      {!tooShort && current?.error ? (
        <div role="alert" className="pzl-alert">
          <p className="pzl-alert__text">{current.error}</p>
          <button type="button" onClick={() => setRetryKey((value) => value + 1)} className="pzl-alert__action">
            Reintentar
          </button>
        </div>
      ) : null}

      {!tooShort && current === null ? (
        <p role="status" className="pzc-muted">
          Cargando rivales…
        </p>
      ) : null}

      {!showAll && noComunas ? (
        <div className="pzc-box">
          <p className="pzc-muted">{NO_COMUNAS_TEXT}</p>
          <div className="pzl-row">
            {addComunas}
            {verTodos}
          </div>
        </div>
      ) : null}

      {!showAll && ready && !noComunas && suggested.length === 0 ? (
        <div className="pzc-box">
          <p className="pzc-muted">{noRivalsText(sportLabel)}</p>
          <div className="pzl-row">
            {verTodos}
            {addComunas}
          </div>
        </div>
      ) : null}

      {showAll && ready && current.teams.length === 0 ? (
        <p className="pzc-box">
          {search === ''
            ? `No encontramos equipos de ${sportLabel} para proponer`
            : `No encontramos equipos de ${sportLabel} con “${search}”`}
        </p>
      ) : null}

      {visible.length > 0 ? (
        <fieldset className="pzl-field" aria-describedby={error ? errorId : undefined}>
          <legend className="pzc-label">{showAll ? 'Equipos' : 'Sugeridos cerca de ti'}</legend>
          <ul className="pzl-options">
            {visible.map((rival) => {
              const inputId = `rival-option-${rival.id}`
              const detailId = `rival-detail-${rival.id}`
              return (
                <li key={rival.id} className="pzl-option">
                  <input
                    id={inputId}
                    type="radio"
                    name="rival"
                    value={rival.id}
                    checked={selectedId === rival.id}
                    onChange={() => onSelect(rival)}
                    disabled={disabled}
                    aria-describedby={detailId}
                    className="pzc-sr"
                  />
                  <Escudo name={rival.name} logoUrl={rival.logoUrl} />
                  <div className="pzl-option__body">
                    <label htmlFor={inputId} className="pzl-option__name">
                      {rival.name}
                    </label>
                    <p id={detailId} className="pzl-option__meta">
                      {rival === pinned ? 'Elegido (no aparece en esta búsqueda)' : null}
                      {rival !== pinned && rival.sharedComunas > 0 ? (
                        <span className="pzl-option__shared">{sharedLabel(rival.sharedComunas)}</span>
                      ) : null}
                      {rival !== pinned && rival.sharedComunas === 0
                        ? rival.comunas.map((comuna) => comuna.nombre).join(', ') || 'Sin comunas'
                        : null}
                    </p>
                  </div>
                  {selectedId === rival.id ? ficha : null}
                </li>
              )
            })}
          </ul>
        </fieldset>
      ) : null}

      {!showAll && ready && suggested.length > 0 ? <div>{verTodos}</div> : null}

      {error ? (
        <p id={errorId} role="alert" className="pzl-error">
          {error}
        </p>
      ) : null}

      {hasMore ? (
        <div className="pzc-more">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore || disabled}
            className="pzc-secondary"
          >
            {loadingMore ? 'Cargando…' : 'Cargar más'}
          </button>
        </div>
      ) : null}
    </div>
  )
}
