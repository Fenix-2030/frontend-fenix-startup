import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { MatchCard } from '../components/MatchCard'
import { Spinner } from '../components/Spinner'
import { MATCH_STATUS_LABELS, MATCH_TABS, MATCH_TAB_LABELS, isMatchTab } from '../constants/matches'
import type { MatchTab } from '../constants/matches'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { useReceivedMatchesCount } from '../hooks/useReceivedMatchesCount'
import { MATCH_STATUSES, listMatches } from '../services/matches'
import type { MatchListParams, MatchStatus, MatchSummary } from '../services/matches'
import { errorMessage } from '../utils/errors'

export const MATCHES_PAGE_SIZE = 20
const LOAD_ERROR = 'No pudimos cargar los partidos.'

const EMPTY_MESSAGES: Record<MatchTab, string> = {
  recibidos: 'No tienes partidos pendientes de respuesta',
  proximos: 'Todavía no tienes partidos',
  enviados: 'Todavía no propusiste partidos',
}

function isMatchStatus(value: string | null): value is MatchStatus {
  return value !== null && (MATCH_STATUSES as readonly string[]).includes(value)
}

function paramsFor(tab: MatchTab, status: MatchStatus | null): MatchListParams {
  if (tab === 'recibidos') {
    return { scope: 'received', status: 'propuesto' }
  }
  if (tab === 'enviados') {
    return { scope: 'sent' }
  }
  return status ? { scope: 'all', status } : { scope: 'all' }
}

interface ListResult {
  /** Consulta a la que pertenece (pestaña|estado|reintento): si no coincide, se está cargando. */
  key: string
  matches: MatchSummary[]
  total: number
  nextOffset: number
  error: string | null
}

const tabId = (tab: MatchTab) => `partidos-tab-${tab}`
const panelId = (tab: MatchTab) => `partidos-panel-${tab}`

/** /partidos — bandeja (Recibidos), todos (Próximos, con filtro de estado) y Enviados. */
export function Matches() {
  const { accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const [searchParams, setSearchParams] = useSearchParams()
  const rawTab = searchParams.get('tab')
  const tab: MatchTab = isMatchTab(rawTab) ? rawTab : 'recibidos'
  const rawStatus = searchParams.get('estado')
  const status: MatchStatus | null = tab === 'proximos' && isMatchStatus(rawStatus) ? rawStatus : null
  const [retryKey, setRetryKey] = useState(0)
  const queryKey = `${tab}|${status ?? ''}|${retryKey}`
  const [result, setResult] = useState<ListResult | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const loadMoreRef = useRef<AbortController | null>(null)
  const tabRefs = useRef<Partial<Record<MatchTab, HTMLButtonElement | null>>>({})
  const receivedCount = useReceivedMatchesCount(accessToken)

  useEffect(() => {
    if (accessToken === null) {
      return undefined
    }
    const controller = new AbortController()
    listMatches(accessToken, { ...paramsFor(tab, status), limit: MATCHES_PAGE_SIZE, offset: 0 }, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setResult({
            key: queryKey,
            matches: data.matches,
            total: data.total,
            nextOffset: data.offset + data.matches.length,
            error: null,
          })
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) {
          return
        }
        setResult({ key: queryKey, matches: [], total: 0, nextOffset: 0, error: errorMessage(error, LOAD_ERROR) })
      })
    return () => {
      controller.abort()
      // Un "Cargar más" en vuelo pertenece a la consulta anterior: se corta y se libera el botón.
      loadMoreRef.current?.abort()
      loadMoreRef.current = null
      setLoadingMore(false)
    }
  }, [accessToken, tab, status, queryKey, logoutOn401])

  const current = result !== null && result.key === queryKey ? result : null
  const loading = current === null

  async function handleLoadMore(): Promise<void> {
    if (accessToken === null || current === null || loadingMore) {
      return
    }
    const controller = new AbortController()
    loadMoreRef.current = controller
    setLoadingMore(true)
    const key = current.key
    try {
      const data = await listMatches(
        accessToken,
        { ...paramsFor(tab, status), limit: MATCHES_PAGE_SIZE, offset: current.nextOffset },
        controller.signal,
      )
      if (controller.signal.aborted) {
        return
      }
      setResult((prev) =>
        prev !== null && prev.key === key
          ? {
              ...prev,
              matches: [...prev.matches, ...data.matches],
              total: data.total,
              nextOffset: data.offset + data.matches.length,
            }
          : prev,
      )
    } catch (error) {
      if (controller.signal.aborted || logoutOn401(error)) {
        return
      }
      setResult((prev) => (prev !== null && prev.key === key ? { ...prev, error: errorMessage(error, LOAD_ERROR) } : prev))
    } finally {
      if (!controller.signal.aborted) {
        setLoadingMore(false)
      }
    }
  }

  function selectTab(next: MatchTab, focus = false): void {
    if (next !== tab) {
      setSearchParams({ tab: next }, { replace: true })
    }
    if (focus) {
      tabRefs.current[next]?.focus()
    }
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    const index = MATCH_TABS.indexOf(tab)
    let next: MatchTab | null = null
    if (event.key === 'ArrowRight') {
      next = MATCH_TABS[(index + 1) % MATCH_TABS.length]
    } else if (event.key === 'ArrowLeft') {
      next = MATCH_TABS[(index - 1 + MATCH_TABS.length) % MATCH_TABS.length]
    } else if (event.key === 'Home') {
      next = MATCH_TABS[0]
    } else if (event.key === 'End') {
      next = MATCH_TABS[MATCH_TABS.length - 1]
    }
    if (next !== null) {
      event.preventDefault()
      selectTab(next, true)
    }
  }

  function selectStatus(next: MatchStatus | null): void {
    setSearchParams(next ? { tab: 'proximos', estado: next } : { tab: 'proximos' }, { replace: true })
  }

  // En "Recibidos" el total del listado es el dato más fresco para el badge.
  const badgeCount = tab === 'recibidos' && current !== null && current.error === null ? current.total : receivedCount
  const hasMore = current !== null && current.nextOffset < current.total

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-6">
      <div className="mx-auto max-w-5xl">
        <Link to={ROUTES.home} className="mb-4 inline-block text-sm font-medium text-indigo-600 hover:text-indigo-700">
          ← Inicio
        </Link>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-gray-900">Partidos</h1>
          <Link
            to={ROUTES.matchesNew}
            className="inline-flex h-11 items-center rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700"
          >
            Proponer partido
          </Link>
        </div>

        <div role="tablist" aria-label="Partidos" className="mb-4 flex border-b border-gray-200">
          {MATCH_TABS.map((item) => {
            const selected = item === tab
            return (
              <button
                key={item}
                ref={(node) => {
                  tabRefs.current[item] = node
                }}
                id={tabId(item)}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={panelId(item)}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectTab(item)}
                onKeyDown={onTabKeyDown}
                className={`-mb-px inline-flex h-11 flex-1 items-center justify-center gap-1.5 border-b-2 px-2 text-sm font-semibold focus:outline-2 focus:outline-indigo-600 sm:flex-none sm:px-4 ${
                  selected
                    ? 'border-indigo-600 text-indigo-700'
                    : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                {MATCH_TAB_LABELS[item]}
                {item === 'recibidos' && badgeCount !== null && badgeCount > 0 ? (
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-indigo-600 px-1.5 text-xs font-semibold text-white">
                    <span aria-hidden="true">{badgeCount}</span>
                    <span className="sr-only">, {badgeCount} pendientes</span>
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>

        {MATCH_TABS.map((item) => (
          <div
            key={item}
            id={panelId(item)}
            role="tabpanel"
            aria-labelledby={tabId(item)}
            hidden={item !== tab}
            tabIndex={item === tab ? 0 : undefined}
            className="focus:outline-none"
          >
            {item === tab ? (
              <>
                {tab === 'proximos' ? (
                  <div role="group" aria-label="Filtrar por estado" className="mb-4 flex flex-wrap gap-2">
                    {[null, ...MATCH_STATUSES].map((option) => {
                      const pressed = option === status
                      return (
                        <button
                          key={option ?? 'todos'}
                          type="button"
                          aria-pressed={pressed}
                          onClick={() => selectStatus(option)}
                          className={`h-11 rounded-full border px-4 text-sm font-medium focus:outline-2 focus:outline-indigo-600 ${
                            pressed
                              ? 'border-indigo-600 bg-indigo-600 text-white'
                              : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                          }`}
                        >
                          {option ? MATCH_STATUS_LABELS[option] : 'Todos'}
                        </button>
                      )
                    })}
                  </div>
                ) : null}

                {current?.error ? (
                  <div
                    role="alert"
                    className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
                  >
                    {current.error}
                    <button
                      type="button"
                      onClick={() => setRetryKey((key) => key + 1)}
                      className="h-11 rounded-md border border-red-300 bg-white px-3 font-medium text-red-600 hover:bg-red-100"
                    >
                      Reintentar
                    </button>
                  </div>
                ) : null}

                {loading ? <Spinner label="Cargando partidos" /> : null}

                {current !== null && current.error === null && current.matches.length === 0 ? (
                  <div className="rounded-lg border border-gray-200 bg-white p-8 text-center shadow-sm">
                    <p className="text-base text-gray-700">
                      {status ? 'No hay partidos con ese estado' : EMPTY_MESSAGES[tab]}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      {status ? (
                        <button
                          type="button"
                          onClick={() => selectStatus(null)}
                          className="h-11 rounded-md border border-gray-300 bg-white px-4 font-medium text-gray-700 hover:bg-gray-50"
                        >
                          Ver todos
                        </button>
                      ) : null}
                      {tab !== 'recibidos' ? (
                        <Link
                          to={ROUTES.matchesNew}
                          className="inline-flex h-11 items-center rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700"
                        >
                          Proponer partido
                        </Link>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {current !== null && current.matches.length > 0 ? (
                  <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {current.matches.map((match) => (
                      <li key={match.id}>
                        <MatchCard match={match} />
                      </li>
                    ))}
                  </ul>
                ) : null}

                {current !== null && current.matches.length > 0 && hasMore ? (
                  <div className="mt-6 flex justify-center">
                    <button
                      type="button"
                      onClick={() => void handleLoadMore()}
                      disabled={loadingMore}
                      className="h-11 rounded-md border border-gray-300 bg-white px-6 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
                    >
                      {loadingMore ? 'Cargando…' : 'Cargar más'}
                    </button>
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        ))}
      </div>
    </main>
  )
}
