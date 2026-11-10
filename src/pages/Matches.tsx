import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Tabs } from '../components/ui/Tabs'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useMotionMode } from '../features/canchas/useMotionMode'
import { FilaDesafio } from '../features/desafios/FilaDesafio'
import {
  BANDEJA_PAGE_SIZE,
  BANDEJA_TABS,
  BANDEJA_TAB_LABELS,
  bandejaParams,
  orderReceived,
  parseBandejaTab,
  pendingCounter,
} from '../features/desafios/bandeja'
import type { BandejaTab } from '../features/desafios/bandeja'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { listMatches } from '../services/matches'
import type { MatchSummary } from '../services/matches'
import { errorMessage } from '../utils/errors'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/desafios/bandeja.css'

const LOAD_ERROR = 'Se cortó la conexión. Reintenta cuando vuelvas a tener señal.'
const CHALLENGE_CTA = 'Desafía a un equipo'

const EMPTY_TITLES: Record<BandejaTab, string> = {
  recibidos: 'Nadie te ha desafiado todavía',
  enviados: 'Todavía no has desafiado a nadie',
  confirmados: 'Todavía no tienes partidos confirmados',
}

interface ListResult {
  /** Consulta a la que pertenece (pestaña|reintento): si no coincide, se está cargando. */
  key: string
  matches: MatchSummary[]
  total: number
  nextOffset: number
  /** Momento de la respuesta: decide qué fechas ya pasaron (estable entre renders). */
  now: number
  error: string | null
  moreError: string | null
}

const tabId = (tab: BandejaTab) => `partidos-tab-${tab}`
const panelId = (tab: BandejaTab) => `partidos-panel-${tab}`

/** /partidos — bandeja de El Desafío (SCRUM-125): Recibidos, Enviados y Confirmados en Pizarra. */
export function Matches() {
  const { accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const mode = useMotionMode()
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = parseBandejaTab(searchParams.get('tab'))
  const [retryKey, setRetryKey] = useState(0)
  const queryKey = `${tab}|${retryKey}`
  const [result, setResult] = useState<ListResult | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const loadMoreRef = useRef<AbortController | null>(null)

  useEffect(() => {
    if (accessToken === null) {
      return undefined
    }
    const controller = new AbortController()
    listMatches(accessToken, { ...bandejaParams(tab), limit: BANDEJA_PAGE_SIZE, offset: 0 }, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setResult({
            key: queryKey,
            matches: data.matches,
            total: data.total,
            nextOffset: data.offset + data.matches.length,
            now: Date.now(),
            error: null,
            moreError: null,
          })
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) {
          return
        }
        setResult({
          key: queryKey,
          matches: [],
          total: 0,
          nextOffset: 0,
          now: Date.now(),
          error: errorMessage(error, LOAD_ERROR),
          moreError: null,
        })
      })
    return () => {
      controller.abort()
      // Un "Ver más" en vuelo pertenece a la consulta anterior: se corta y se libera el botón.
      loadMoreRef.current?.abort()
      loadMoreRef.current = null
      setLoadingMore(false)
    }
  }, [accessToken, tab, queryKey, logoutOn401])

  const current = result !== null && result.key === queryKey ? result : null

  // El contador de Recibidos se recuerda al cambiar de pestaña (sin pedirlo de nuevo).
  // (Ajuste de estado durante el render, patrón de React para datos derivados de la consulta.)
  const [lastReceived, setLastReceived] = useState<ListResult | null>(null)
  if (tab === 'recibidos' && current !== null && current.error === null && current !== lastReceived) {
    setLastReceived(current)
  }
  const receivedSource = tab === 'recibidos' && current !== null && current.error === null ? current : lastReceived
  const badge =
    receivedSource === null ? null : pendingCounter(receivedSource.matches, receivedSource.total, receivedSource.now)

  /** "Ver más": recibe la sesión y la consulta cargada desde el botón, que solo existe con ambas. */
  async function handleLoadMore(token: string, loaded: ListResult): Promise<void> {
    const controller = new AbortController()
    loadMoreRef.current = controller
    setLoadingMore(true)
    const key = loaded.key
    try {
      const data = await listMatches(
        token,
        { ...bandejaParams(tab), limit: BANDEJA_PAGE_SIZE, offset: loaded.nextOffset },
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
              now: Date.now(),
              moreError: null,
            }
          : prev,
      )
    } catch (error) {
      if (controller.signal.aborted || logoutOn401(error)) {
        return
      }
      setResult((prev) =>
        prev !== null && prev.key === key ? { ...prev, moreError: errorMessage(error, LOAD_ERROR) } : prev,
      )
    } finally {
      if (!controller.signal.aborted) {
        setLoadingMore(false)
      }
    }
  }

  function selectTab(next: BandejaTab): void {
    setSearchParams({ tab: next }, { replace: true })
  }

  const isEmpty = current !== null && current.error === null && current.matches.length === 0
  const hasMore = current !== null && current.error === null && current.nextOffset < current.total
  const rows = current === null ? [] : tab === 'recibidos' ? orderReceived(current.matches, current.now) : current.matches

  return (
    <main className="pz-app pzc pzb" data-mode={mode}>
      <section className="pzc-section pzb-section" aria-labelledby="bandeja-title">
        <Link to={ROUTES.home} className="pzc-back">
          <span aria-hidden="true">←</span> Inicio
        </Link>
        <header className="pzb-head">
          <div>
            <p className="pzc-eyebrow">El Desafío</p>
            <h1 id="bandeja-title" className="pzc-h1">
              Mis desafíos
            </h1>
          </div>
          {isEmpty ? null : (
            <Link to={ROUTES.matchesNew} className="pzc-secondary">
              {CHALLENGE_CTA}
            </Link>
          )}
        </header>

        <Tabs
          label="Mis desafíos"
          className="pzb-tabs"
          tabClassName="pzb-tab"
          items={BANDEJA_TABS}
          selected={tab}
          onSelect={selectTab}
          tabId={tabId}
          panelId={panelId}
          renderTab={(item) => (
            <>
              {BANDEJA_TAB_LABELS[item]}
              {item === 'recibidos' && badge !== null ? (
                <span className="pzb-badge">
                  <span aria-hidden="true">{badge.label}</span>
                  <span className="pzc-sr">
                    , {badge.partial ? `${badge.count} o más` : badge.count} {badge.count === 1 && !badge.partial ? 'pendiente' : 'pendientes'}
                  </span>
                </span>
              ) : null}
            </>
          )}
        />

        {BANDEJA_TABS.map((item) => (
          <div
            key={item}
            id={panelId(item)}
            role="tabpanel"
            aria-labelledby={tabId(item)}
            hidden={item !== tab}
            tabIndex={item === tab ? 0 : undefined}
            className="pzb-panel"
          >
            {item === tab ? (
              <>
                {current === null ? (
                  <div className="pzb-skeleton" role="status" aria-label="Cargando desafíos">
                    {[0, 1, 2].map((index) => (
                      <div key={index} className="pzb-skel" aria-hidden="true">
                        <span className="pzb-skel__shields" />
                        <span className="pzb-skel__lines">
                          <span className="pzc-skel__line" />
                          <span className="pzc-skel__line pzb-skel__line--short" />
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}

                {current?.error ? (
                  <div role="alert" className="pzc-box">
                    <p className="pzc-h2">No pudimos cargar tus desafíos</p>
                    <p className="pzc-muted">{current.error}</p>
                    <button type="button" className="pzc-cta" onClick={() => setRetryKey((key) => key + 1)}>
                      Reintentar
                    </button>
                  </div>
                ) : null}

                {isEmpty ? (
                  <div className="pzc-box">
                    <h2 className="pzc-h2">{EMPTY_TITLES[tab]}</h2>
                    <Link to={ROUTES.matchesNew} className="pzc-cta">
                      {CHALLENGE_CTA}
                    </Link>
                  </div>
                ) : null}

                {rows.length > 0 && current !== null ? (
                  <ul className="pzb-list">
                    {rows.map((match) => (
                      <li key={match.id}>
                        <FilaDesafio match={match} tab={tab} now={current.now} />
                      </li>
                    ))}
                  </ul>
                ) : null}

                {current?.moreError ? (
                  <p role="alert" className="pzc-more-error">
                    {current.moreError}
                  </p>
                ) : null}

                {accessToken !== null && current !== null && rows.length > 0 && hasMore ? (
                  <div className="pzc-more">
                    <button
                      type="button"
                      className="pzc-secondary"
                      onClick={() => void handleLoadMore(accessToken, current)}
                      disabled={loadingMore}
                    >
                      {loadingMore ? 'Cargando…' : 'Ver más'}
                    </button>
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        ))}
      </section>
    </main>
  )
}
