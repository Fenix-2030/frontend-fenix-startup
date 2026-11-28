import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ROUTES, matchDetailPath, newMatchPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { LanzarDesafioLink } from '../features/desafios/LanzarDesafioLink'
import { Composer } from '../features/muro/Composer'
import { FaltaResultado } from '../features/muro/FaltaResultado'
import { usePendingResults } from '../features/muro/usePendingResults'
import { useBottomBar } from '../features/muro/useBottomBar'
import { useHiddenResults } from '../features/muro/useHiddenResults'
import { MatchVersus } from '../features/muro/MatchVersus'
import { NextMatchPlaceholder } from '../features/muro/NextMatchPlaceholder'
import { readNextMatchShape, writeNextMatchShape } from '../features/muro/nextMatchMemory'
import { useKeepLoadingHeight } from '../features/muro/useKeepLoadingHeight'
import { PostActions } from '../features/muro/PostActions'
import { PostCard } from '../features/muro/PostCard'
import { CalendarIcon, CourtIcon, TeamsIcon } from '../features/muro/icons'
import {
  FILTER_LABELS,
  attachableMatches,
  muroEyebrow,
  nextConfirmedMatch,
  summarySides,
} from '../features/muro/muroText'
import { useFeed } from '../features/muro/useFeed'
import { RESULT_PARAM, useResultToPublish } from '../features/muro/useResultToPublish'
import { useMuroContext } from '../features/muro/useMuroContext'
import { ChallengeToast } from '../features/notificaciones/ChallengeToast'
import { PanelCapitan } from '../features/panel/PanelCapitan'
import { bestDay, launchLabelFor, weekAhead } from '../features/panel/panel'
import { readPanelShape, writePanelShape } from '../features/panel/panelMemory'
import { usePanelCapitan } from '../features/panel/usePanelCapitan'
import { NotificationBell } from '../features/notificaciones/NotificationBell'
import { useUnreadCount } from '../features/notificaciones/useUnreadCount'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { useMediaQuery } from '../landing/pizarra/useMediaQuery'
import { useReceivedMatchesCount } from '../hooks/useReceivedMatchesCount'
import { ApiError } from '../services/api'
import { POST_FILTERS, deletePost } from '../services/posts'
import type { PostFilter, PostView } from '../services/posts'
import { decodeJwtSubject } from '../utils/jwt'
import { errorMessage } from '../utils/errors'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/desafios/bandeja.css'
import '../features/inicio/inicio.css'
import '../features/muro/muro.css'

export const DELETE_ERROR = 'No pudimos borrar la publicación. Intenta de nuevo.'
export const EMPTY_TITLE = 'Muro tranquilo por ahora.'
export const EMPTY_TEXT = 'Publica algo y que tu equipo se entere primero.'
/** SCRUM-211: "Tu próximo partido" sin partido (el botón va aparte: un solo azul por vista). */
export const NO_MATCH_TEXT = 'Sin partidos agendados'
export const NO_MATCH_HINT = 'Desafía a un equipo de tus comunas y juega esta semana.'
export const LAUNCH_SUPPORT = 'Rival, cancha y hora. 3 pasos.'
/** SCRUM-234: con disponibilidad del equipo, el desafío parte del día con más gente. */
export const LAUNCH_SUPPORT_BEST_DAY = 'Parte con el día en que más gente tienes.'
export const LAUNCH_SUPPORT_NO_TEAM = 'Con equipo armado ya puedes desafiar.'
/** Desde este ancho el muro es de dos columnas y el botón vive en "Tu próximo partido" (SCRUM-211). */
export const DESKTOP_QUERY = '(min-width: 900px)'

/** Relojes de "hace N min": se refrescan cada minuto. */
const CLOCK_MS = 60_000

function pendingText(count: number): string {
  return count === 1 ? '1 pendiente de respuesta' : `${count} pendientes de respuesta`
}

/**
 * SCRUM-172 · Muro de inicio con sesión (SPEC SCRUM-169, Pizarra D6). Saludo, composer,
 * filtros, feed paginado por cursor, próximo partido, accesos y CTA "Lanzar desafío".
 */
export function Muro() {
  const { accessToken } = useAuth()
  // RequireAuth ya garantiza el token; sin él (sesión cerrándose) no se pinta nada.
  return accessToken === null ? null : <MuroScreen accessToken={accessToken} />
}

function MuroScreen({ accessToken }: { accessToken: string }) {
  const { user, logout } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const context = useMuroContext(accessToken)
  const [filter, setFilter] = useState<PostFilter>('all')
  const feed = useFeed(accessToken, filter)
  const pendingMatches = useReceivedMatchesCount(accessToken)
  const unread = useUnreadCount(accessToken)
  // SCRUM-199: "Falta el resultado" y resultado que llega desde el cartel. SCRUM-205: es una franja
  // fija sobre el dock (no mueve el muro); "Ahora no" la oculta por la sesión para ese partido.
  const meId = context.me.status === 'ready' ? context.me.value.id : null
  const hiddenResults = useHiddenResults(meId ?? user?.id ?? decodeJwtSubject(accessToken))
  const pendingResults = usePendingResults(accessToken, hiddenResults.isHidden)
  const [searchParams, setSearchParams] = useSearchParams()
  const resultMatchId = searchParams.get(RESULT_PARAM)
  const resultToPublish = useResultToPublish(accessToken, resultMatchId)
  const [now, setNow] = useState(() => Date.now())
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set())
  const [announcement, setAnnouncement] = useState('')
  const feedHeadingRef = useRef<HTMLHeadingElement>(null)
  const bellRef = useRef<HTMLAnchorElement>(null)
  const dockRef = useRef<HTMLDivElement>(null)
  const stripRef = useRef<HTMLElement>(null)
  const challengeRef = useRef<HTMLAnchorElement>(null)
  const bottomBar = useBottomBar(dockRef, stripRef)
  // SCRUM-211: en escritorio no hay barra inferior; el botón va dentro de "Tu próximo partido".
  const desktop = useMediaQuery(DESKTOP_QUERY)
  const nextHeadingId = useId()
  const feedHeadingId = useId()

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS)
    return () => window.clearInterval(timer)
  }, [])

  const me = context.me.status === 'ready' ? context.me.value : null
  const name = me?.nombre ?? user?.nombre ?? ''
  // El `sub` del access token es el id del usuario (sesión restaurada sin /me).
  const myId = me?.id ?? decodeJwtSubject(accessToken)
  const comunas = me?.comunas ?? user?.comunas ?? []
  const matches = context.matches.status === 'ready' ? context.matches.value : []
  const nextMatch = nextConfirmedMatch(matches, now)
  // SCRUM-206 (AC-3): mientras carga, "Tu próximo partido" ocupa el alto de la forma que tuvo la
  // última vez (versus o sin partido) para no empujar el muro cuando llega la respuesta.
  const shapeUserId = user?.id ?? decodeJwtSubject(accessToken)
  const [expectedShape] = useState(() => readNextMatchShape(shapeUserId))
  const finalShape = context.matches.status === 'ready' ? (nextMatch ? 'versus' : 'vacio') : null
  useEffect(() => {
    if (finalShape !== null) writeNextMatchShape(shapeUserId, finalShape)
  }, [finalShape, shapeUserId])
  // Review S1: si GET /matches falla, el error conserva el alto del esqueleto (no sube el muro).
  const nextRef = useRef<HTMLElement>(null)
  useKeepLoadingHeight(nextRef, context.matches.status)

  // SCRUM-234 · Panel del capitán: del primer equipo que capitaneo. Mientras cargan los equipos se
  // reserva su alto si la última vez lo hubo (o no hay dato), para que no empuje el muro al llegar.
  const [expectedPanel] = useState(() => readPanelShape(shapeUserId))
  const captainTeam =
    context.teams.status === 'ready' ? (context.teams.value.find((team) => team.myRole === 'capitan') ?? null) : null
  const panelShape = context.teams.status === 'loading' ? null : captainTeam ? 'panel' : 'sin'
  useEffect(() => {
    if (panelShape !== null) writePanelShape(shapeUserId, panelShape)
  }, [panelShape, shapeUserId])
  const panel = usePanelCapitan(accessToken, captainTeam?.id ?? null)
  const showPanel = context.teams.status === 'loading' ? expectedPanel === 'panel' : captainTeam !== null
  const bestPanelDay =
    captainTeam !== null && panel.availability.status === 'ready'
      ? bestDay(weekAhead(panel.availability.value, new Date(now)))
      : null
  // SCRUM-211 · Un solo botón azul por vista: en móvil va en la barra fija; en escritorio, dentro de
  // "Tu próximo partido". Sin equipo no abre el flujo: lleva a armar equipo.
  const noTeam = context.teams.status === 'ready' && context.teams.value.length === 0
  const launch = (
    <LanzarDesafioLink
      ref={challengeRef}
      to={
        bestPanelDay !== null && captainTeam !== null
          ? newMatchPath(captainTeam.id, undefined, { day: bestPanelDay.dayKey, slot: bestPanelDay.slot })
          : newMatchPath()
      }
      label={launchLabelFor(bestPanelDay?.name ?? null)}
      noTeam={noTeam}
      className={desktop ? undefined : 'pzc-dock__primary'}
    />
  )

  const clearResult = useCallback(() => {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete(RESULT_PARAM)
        return next
      },
      { replace: true },
    )
  }, [setSearchParams])

  const handlePublished = useCallback(
    (post: PostView) => {
      setNow(Date.now())
      // SCRUM-199: publicado el resultado, el composer vuelve a su forma normal.
      if (resultMatchId !== null) clearResult()
      setFresh((current) => new Set(current).add(post.id))
      // S2: con un filtro que no incluye su destino, la publicación no entra al feed visible.
      const shown = feed.prepend(post)
      setAnnouncement(shown ? 'Publicación publicada.' : 'Publicación publicada. Elige "Todo" para verla en el muro.')
    },
    [feed, clearResult, resultMatchId],
  )

  const handleDelete = useCallback(
    async (post: PostView) => {
      try {
        await deletePost(accessToken, post.id)
      } catch (error) {
        if (logoutOn401(error)) return
        // 404: ya no existe o ya no es visible; se quita igual.
        if (!(error instanceof ApiError && error.status === 404)) {
          throw new Error(errorMessage(error, DELETE_ERROR), { cause: error })
        }
      }
      feed.remove(post.id)
      setAnnouncement('Publicación borrada.')
      // El foco estaba en el modal de la publicación que ya no existe: va al título del feed.
      window.setTimeout(() => feedHeadingRef.current?.focus(), 0)
    },
    [accessToken, feed, logoutOn401],
  )

  const { state } = feed

  return (
    <main
      className="pz-app pzc pzm"
      style={{ '--pzm-dock-h': `${bottomBar.dock}px`, '--pzm-strip-h': `${bottomBar.strip}px` } as CSSProperties}
    >
      <div className="pzm-wrap">
        <header className="pzm-top">
          <p className="pzc-eyebrow pzm-brand">Fénix</p>
          <nav aria-label="Navegación principal" className="pzm-nav">
            <ul className="pzm-nav__list">
              <li>
                <Link to={ROUTES.muro} className="pzm-nav__link" aria-current="page">
                  Muro
                </Link>
              </li>
              <li>
                <Link to={ROUTES.teams} className="pzm-nav__link">
                  Mis equipos
                </Link>
              </li>
              <li>
                <Link to={ROUTES.venues} className="pzm-nav__link">
                  Canchas
                </Link>
              </li>
              <li>
                <Link
                  to={pendingMatches ? `${ROUTES.matches}?tab=recibidos` : ROUTES.matches}
                  className="pzm-nav__link"
                >
                  Partidos
                  {pendingMatches ? (
                    <span className="pzb-badge">
                      <span aria-hidden="true">{pendingMatches}</span>
                      <span className="pzc-sr">, {pendingText(pendingMatches)}</span>
                    </span>
                  ) : null}
                </Link>
              </li>
            </ul>
          </nav>
          <NotificationBell ref={bellRef} count={unread.count?.total ?? null} />
          <Link to={ROUTES.profile} aria-label="Mi perfil" className="pzi-avatar pzm-top__avatar">
            <span aria-hidden="true">{(Array.from(name.trim())[0] ?? 'U').toUpperCase()}</span>
          </Link>
        </header>
        <ChallengeToast
          accessToken={accessToken}
          unread={unread.count}
          onRead={unread.refresh}
          returnFocusRef={bellRef}
        />

        <div className="pzm-grid">
          <header className="pzm-greet">
            <p className="pzc-eyebrow">{muroEyebrow(comunas.map((comuna) => comuna.nombre))}</p>
            <h1 className="pzm-h1">
              {name ? `Hola, ${name}. ` : 'Hola. '}
              <span className="pzm-accent">Esto pasa en tu cancha.</span>
            </h1>
          </header>

          <div className="pzm-upnext">
            {showPanel ? (
              <PanelCapitan team={captainTeam} data={panel} hasNextMatch={nextMatch !== null} now={now} />
            ) : null}
            <section ref={nextRef} className="pzm-card pzm-next" aria-labelledby={nextHeadingId}>
              <h2 id={nextHeadingId} className="pzm-h2">
                Tu próximo partido
              </h2>
              {context.matches.status === 'loading' ? (
                <NextMatchPlaceholder shape={expectedShape} />
              ) : context.matches.status === 'error' ? (
                <p className="pzm-muted">No pudimos cargar tus partidos.</p>
              ) : nextMatch ? (
                <>
                  <MatchVersus
                    match={{
                      status: nextMatch.status,
                      startAt: nextMatch.startAt,
                      venue: nextMatch.venue,
                      teams: summarySides(nextMatch),
                    }}
                  />
                  <Link to={matchDetailPath(nextMatch.id)} className="pzm-link">
                    Ver partido
                  </Link>
                </>
              ) : (
                <>
                  <p className="pzm-muted">{NO_MATCH_TEXT}</p>
                  <p className="pzm-next__hint">{NO_MATCH_HINT}</p>
                </>
              )}
              {desktop ? (
                <div className="pzm-next__cta">
                  {launch}
                  <p className="pzm-next__support">
                    {noTeam ? LAUNCH_SUPPORT_NO_TEAM : bestPanelDay !== null ? LAUNCH_SUPPORT_BEST_DAY : LAUNCH_SUPPORT}
                  </p>
                </div>
              ) : null}
            </section>
          </div>

          <div className="pzm-main">
            {resultToPublish.status === 'error' ? (
              <div className="pzm-card pzm-state" role="alert">
                <p>{resultToPublish.message}</p>
                <button type="button" className="pzc-secondary" onClick={clearResult}>
                  Publicar sin el resultado
                </button>
              </div>
            ) : null}
            {resultToPublish.status === 'loading' ? (
              <p role="status" className="pzm-muted">
                Cargando el resultado…
              </p>
            ) : null}
            <Composer
              accessToken={accessToken}
              authorName={name || 'U'}
              comunas={context.me.status === 'loading' ? null : (me?.comunas ?? user?.comunas ?? [])}
              teams={
                context.teams.status === 'loading'
                  ? null
                  : context.teams.status === 'ready'
                    ? context.teams.value
                    : []
              }
              attachable={attachableMatches(matches, now)}
              contextError={context.me.status === 'error' || context.teams.status === 'error'}
              onRetryContext={context.retry}
              onPublished={handlePublished}
              result={resultToPublish.status === 'ready' ? resultToPublish.value : null}
              onRemoveResult={clearResult}
            />

            <div role="group" aria-label="Filtrar el muro" className="pzm-filters">
              {POST_FILTERS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className="pzc-filter-chip pzm-filter"
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                >
                  {FILTER_LABELS[value]}
                </button>
              ))}
            </div>

            <section className="pzm-feed" aria-labelledby={feedHeadingId} aria-busy={state.status === 'loading'}>
              <h2 id={feedHeadingId} ref={feedHeadingRef} tabIndex={-1} className="pzc-sr">
                Publicaciones
              </h2>
              {state.status === 'loading' ? (
                <>
                  <p role="status" className="pzc-sr">
                    Cargando publicaciones…
                  </p>
                  {[0, 1, 2].map((index) => (
                    <div key={index} className="pzm-card pzm-skeleton" aria-hidden="true" data-testid="muro-skeleton">
                      <span className="pzm-skeleton__line app-skeleton" />
                      <span className="pzm-skeleton__line pzm-skeleton__line--short app-skeleton" />
                    </div>
                  ))}
                </>
              ) : state.status === 'error' ? (
                <div className="pzm-card pzm-state" role="alert">
                  <p>{state.message}</p>
                  <button type="button" className="pzc-secondary" onClick={feed.retry}>
                    Reintentar
                  </button>
                </div>
              ) : state.items.length === 0 ? (
                <div className="pzm-empty">
                  <p className="pzm-empty__title">{EMPTY_TITLE}</p>
                  <p className="pzm-muted">{EMPTY_TEXT}</p>
                </div>
              ) : (
                <>
                  {state.items.map((post) => (
                    <PostCard
                      key={post.id}
                      post={post}
                      mine={myId !== null && post.author.id === myId}
                      now={now}
                      fresh={fresh.has(post.id)}
                      onDelete={handleDelete}
                      actions={
                        <PostActions
                          post={post}
                          accessToken={accessToken}
                          now={now}
                          onChange={(change) => feed.update(post.id, change)}
                        />
                      }
                    />
                  ))}
                  {feed.moreError ? (
                    <p role="alert" className="pzm-error">
                      {feed.moreError}
                    </p>
                  ) : null}
                  {state.nextCursor !== null ? (
                    <button
                      type="button"
                      className="pzc-secondary pzm-more"
                      onClick={feed.loadMore}
                      disabled={feed.loadingMore}
                      aria-disabled={feed.loadingMore || undefined}
                    >
                      {feed.loadingMore ? 'Cargando…' : 'Cargar más'}
                    </button>
                  ) : null}
                </>
              )}
            </section>
            <p role="status" className="pzc-sr">
              {announcement}
            </p>
          </div>

          <aside className="pzm-aside" aria-label="Accesos y reglas">
            <nav aria-label="Accesos rápidos">
              <ul className="pzi-grid">
                <li>
                  <Link to={ROUTES.teams} className="pzb-row pzi-tile">
                    <TeamsIcon />
                    <span className="pzi-tile__label">Mis equipos</span>
                  </Link>
                </li>
                <li>
                  <Link to={ROUTES.venues} className="pzb-row pzi-tile">
                    <CourtIcon />
                    <span className="pzi-tile__label">Canchas</span>
                  </Link>
                </li>
                <li>
                  <Link to={ROUTES.matches} className="pzb-row pzi-tile">
                    <CalendarIcon />
                    <span className="pzi-tile__label">Partidos</span>
                  </Link>
                </li>
              </ul>
            </nav>
            <div className="pzm-rules">
              <p className="pzm-rules__title">Se comenta como en la cancha.</p>
              <p className="pzm-muted">
                Con respeto y sin funar a nadie. Lo que publicas lo ven solo tus comunas o tu equipo.
              </p>
            </div>
            <div className="pzi-logout-row">
              <button type="button" className="pzi-logout" onClick={() => void logout()}>
                Cerrar sesión
              </button>
            </div>
          </aside>
        </div>
      </div>

      {/* SCRUM-205 · Franja fija "Falta el resultado" encima del dock (sube desde detrás de él). En el
          DOM va después del contenido y antes del dock: contenido → franja → "Lanzar desafío". */}
      <FaltaResultado
        pending={pendingResults}
        onDismiss={hiddenResults.hide}
        returnFocusRef={challengeRef}
        stripRef={stripRef}
      />
      {/* SCRUM-211: la barra fija es solo de móvil; en escritorio queda oculta (alto 0 para la franja). */}
      <div className="pzc-dock" ref={dockRef} hidden={desktop}>
        <div className="pzc-dock__inner pzc-dock__inner--narrow">{desktop ? null : launch}</div>
      </div>
    </main>
  )
}
