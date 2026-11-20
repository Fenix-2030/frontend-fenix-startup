import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ROUTES, venueDetailPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { SPORT_TOKENS } from '../constants/sports'
import { Cancha } from '../features/canchas/Cancha'
import { CoverflowScene } from '../features/canchas/CoverflowScene'
import { PICO_MS, PICO_TILT, PREFETCH_AHEAD, PREFETCH_DELAY_MS, cardHeight, cardWidth, isWide } from '../features/canchas/coverflow'
import type { PicoPhase } from '../features/canchas/coverflow'
import { rememberSelector } from '../features/canchas/selectorMemory'
import type { VenueNavState } from '../features/canchas/selectorMemory'
import { TarjetaCancha } from '../features/canchas/TarjetaCancha'
import { useMotionMode, useViewportWidth } from '../features/canchas/useMotionMode'
import { useVenueSelector } from '../features/canchas/useVenueSelector'
import {
  SPORT_CHIP,
  comunaLabel,
  emptyTitle,
  illustrationSport,
  resultText,
  venueLabel,
} from '../features/canchas/venueText'
import type { VenueSummary } from '../services/venues'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'

/**
 * SCRUM-76 · "Encuentra cancha": selector coverflow "Marquesina" (SPEC SCRUM-74, dirección 1a).
 * Reemplaza el listado de canchas. 3D con CSS; con "reducir movimiento", alto < 480 px,
 * `?reduced=1` o equipo lento, grilla 2D con el mismo contenido y las mismas acciones.
 * Elegir una cancha abre su detalle (el "momento pico" de entrada es SCRUM-118).
 */
export function Venues() {
  const mode = useMotionMode()
  const is3d = mode === '3d'
  const viewportW = useViewportWidth()
  const navigate = useNavigate()
  // SCRUM-118: al volver del detalle (state.returnTo) se reutiliza el listado y se parte en
  // esa cancha, en la pose del pico. Cualquier otra entrada pide el listado de nuevo.
  const location = useLocation()
  const returnTo = (location.state as VenueNavState | null)?.returnTo ?? null
  const sel = useVenueSelector({ animated: is3d, restore: returnTo !== null })
  const { venues, total, status, sport, comuna, teamComunas, comunas, team } = sel
  const userId = useAuth().user?.id

  // El índice pertenece a un listado: con un listado nuevo (filtro, reintento) vuelve a 0.
  const [pick, setPick] = useState(() => {
    const found = returnTo ? venues.findIndex((v) => v.id === returnTo) : -1
    return { list: sel.listKey, idx: Math.max(0, found) }
  })
  const [pico, setPico] = useState<PicoPhase | null>(() =>
    returnTo && is3d && total > 1 && venues.some((v) => v.id === returnTo) ? 'pose' : null,
  )
  const [singleEnter, setSingleEnter] = useState(false)
  const [enteringTarget, setEnteringTarget] = useState<VenueSummary | null>(null)
  const picoTimer = useRef<number | null>(null)
  const rawIdx = pick.list === sel.listKey ? pick.idx : 0
  const idx = Math.max(0, Math.min(rawIdx, venues.length - 1))
  const setIdxState = useCallback((i: number) => setPick({ list: sel.listKey, idx: i }), [sel.listKey])
  const rootRef = useRef<HTMLElement>(null)
  const focusNext = useRef(false)

  const comunaName = comuna === 'team' ? null : (comunas.find((c) => c.id === comuna)?.nombre ?? null)
  const summaryText = resultText({ total, sport, comunaName, teamHasComunas: teamComunas.length > 0 })
  // Anuncio del resultado: cambia solo cuando se aplica un listado (no durante la carga).
  const announce = status === 'ready' && sel.phase !== 'out' ? summaryText : ''

  useEffect(() => {
    if (!focusNext.current) return
    focusNext.current = false
    rootRef.current?.querySelector<HTMLElement>('[data-active="1"]')?.focus({ preventScroll: true })
  })

  const { loadMore, loadingMore } = sel
  // Durante la salida/preparación de un filtro, el listado visible ya no es el vigente.
  const transitioning = sel.phase === 'out' || sel.phase === 'pre'
  const prefetchTimer = useRef<number | null>(null)
  // El prefetch programado pertenece al listado vigente: se cancela si cambia (filtro) o al salir.
  useEffect(
    () => () => {
      if (prefetchTimer.current !== null) window.clearTimeout(prefetchTimer.current)
      prefetchTimer.current = null
    },
    [sel.listKey],
  )
  const setIdx = useCallback(
    (i: number, focus = false) => {
      if (venues.length === 0 || transitioning) return
      const next = Math.max(0, Math.min(venues.length - 1, i))
      focusNext.current = focus
      setIdxState(next)
      // Prefetch de la página siguiente a los 250 ms (SPEC §4.3); un fallo previo se reintenta aquí.
      if (next >= venues.length - PREFETCH_AHEAD && venues.length < total && !loadingMore && prefetchTimer.current === null) {
        prefetchTimer.current = window.setTimeout(() => {
          prefetchTimer.current = null
          void loadMore()
        }, PREFETCH_DELAY_MS)
      }
    },
    [venues.length, total, loadingMore, loadMore, setIdxState, transitioning],
  )

  /** "Fin": carga lo que falte y va a la última. */
  async function goEnd() {
    const loaded = venues.length < total ? await loadMore(true) : venues.length
    focusNext.current = true
    setIdxState(Math.max(0, loaded - 1))
  }

  const openDetail = useCallback(
    (v: VenueSummary, enter: boolean) => {
      if (picoTimer.current !== null) window.clearTimeout(picoTimer.current)
      picoTimer.current = null
      rememberSelector(userId, { venueId: v.id })
      const state: VenueNavState = { enter }
      navigate(venueDetailPath(v.id), { state })
    },
    [navigate, userId],
  )

  /** Elegir la activa: momento pico (SPEC §5) en 3D; en 2D, directo al detalle. */
  function choose(v: VenueSummary) {
    if (transitioning || pico === 'pose' || pico === 'leave') return
    if (pico === 'enter' || singleEnter) {
      openDetail(enteringTarget ?? v, true)
      return
    }
    if (!is3d) {
      openDetail(v, false)
      return
    }
    // La cancha queda fijada: si el listado cambia durante el pico, Escape/"Saltar" abren esta.
    setEnteringTarget(v)
    if (total === 1) setSingleEnter(true)
    else setPico('enter')
    picoTimer.current = window.setTimeout(() => openDetail(v, true), PICO_MS)
  }

  // Escape durante el pico: directo al detalle.
  const entering = pico === 'enter' || singleEnter
  const enteringVenue = entering ? enteringTarget : null
  useEffect(() => {
    if (!enteringVenue) return undefined
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') openDetail(enteringVenue, true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enteringVenue, openDetail])
  useEffect(
    () => () => {
      if (picoTimer.current !== null) window.clearTimeout(picoTimer.current)
    },
    [],
  )

  // Camino inverso al volver del detalle: pose sin transición → dos frames → reposo animado.
  useEffect(() => {
    if (pico !== 'pose') return undefined
    let raf = 0
    let timer = 0
    raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        setPico('leave')
        timer = window.setTimeout(() => {
          setPico(null)
          rootRef.current?.querySelector<HTMLElement>('[data-active="1"]')?.focus({ preventScroll: true })
        }, 650)
      })
    })
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(timer)
    }
    // Solo al montar en la pose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Sin animación (2D o una sola cancha): el foco vuelve directo a la cancha de la que se volvió.
  useEffect(() => {
    if (returnTo && pico === null) {
      rootRef.current?.querySelector<HTMLElement>('[data-active="1"]')?.focus({ preventScroll: true })
    }
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const wide = isWide(viewportW)
  const W = cardWidth(viewportW)
  const H = cardHeight(W)
  const stageH = H + 40 + 72
  const ready = status === 'ready'
  const showScene = ready && total > 1 && is3d
  const showGrid = ready && total > 1 && !is3d
  const showSingle = ready && venues.length > 0 && total === 1
  const showEmpty = ready && total === 0
  const activeVenue = venues[idx]
  const noTeamComHint = team !== null && teamComunas.length === 0 && comuna === 'team'
  const resultLine = status === 'loading' || sel.phase === 'out' ? 'Buscando canchas…' : ready ? summaryText : ''

  return (
    <main ref={rootRef} className="pz-app pzc" data-mode={mode}>
      <p className="pzc-sr" role="status" aria-live="polite">
        {announce}
      </p>
      <section className="pzc-section" aria-labelledby="sel-title">
        <Link to={ROUTES.home} className="pzc-back">
          <span aria-hidden="true">←</span> Inicio
        </Link>
        <div className="pzc-head">
          <div>
            <p className="pzc-eyebrow">Encuentra cancha</p>
            <h1 id="sel-title" className="pzc-h1">
              Elige tu cancha
            </h1>
          </div>
          <div className="pzc-filters">
            <div role="group" aria-label="Deporte" className="pzc-chips">
              {SPORT_TOKENS.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="pzc-filter-chip"
                  aria-pressed={s === sport}
                  onClick={() => s !== sport && sel.setSport(s)}
                >
                  {s === 'basquetbol' ? <span className="pzc-dot" aria-hidden="true" /> : null}
                  {SPORT_CHIP[s]}
                </button>
              ))}
            </div>
            <div className="pzc-comuna">
              <label htmlFor="f-filter-comuna" className="pzc-label">
                Comuna
              </label>
              <select
                id="f-filter-comuna"
                className="pzc-select"
                value={comuna}
                onChange={(e) => sel.setComuna(e.target.value)}
              >
                <option value="team">{teamComunas.length > 0 ? 'Tus comunas primero' : 'Todas las comunas'}</option>
                {teamComunas.length > 0 ? (
                  <optgroup label="Comunas de tu equipo">
                    {teamComunas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                <optgroup label="Todas las comunas">
                  {comunas.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          </div>
        </div>
        {noTeamComHint ? (
          <p className="pzc-hint">Agrega las comunas de tu equipo para ver primero las cercanas.</p>
        ) : null}
        <p className="pzc-result" aria-hidden="true">
          {resultLine}
        </p>

        {status === 'loading' ? (
          <div className="pzc-skeleton" aria-hidden="true" style={{ height: stageH }} data-testid="pzc-skeleton">
            {[0.86, 1, 0.86].map((sc, i) => (
              <div
                key={i}
                className="pzc-skel"
                style={{ width: W, height: H, margin: `0 ${-W * 0.2}px`, transform: `scale(${sc})`, zIndex: sc === 1 ? 2 : 1 }}
              >
                <div className="pzc-skel__bar" />
                <div className="pzc-skel__art">
                  <Cancha sport={sport} line="var(--pz-gris)" />
                </div>
                <div className="pzc-skel__line" />
                <div className="pzc-skel__pill" />
              </div>
            ))}
            <span className="pzc-sr">Cargando canchas…</span>
          </div>
        ) : null}

        {status === 'error' ? (
          <div role="alert" className="pzc-box" style={{ minHeight: stageH }}>
            <div className="pzc-box__art" aria-hidden="true">
              <Cancha sport={sport} line="var(--pz-tile)" />
            </div>
            <h2 className="pzc-h2">No pudimos cargar las canchas</h2>
            <p className="pzc-muted">Revisa tu conexión e intenta de nuevo. Tus filtros se mantienen.</p>
            <button type="button" className="pzc-cta" onClick={sel.retry}>
              Reintentar
            </button>
          </div>
        ) : null}

        {showEmpty ? (
          <div className="pzc-box" style={{ minHeight: stageH }}>
            <div className="pzc-box__art" aria-hidden="true">
              <Cancha sport={sport} line="var(--pz-tile)" />
            </div>
            <h2 className="pzc-h2">{emptyTitle(sport, comunaName)}</h2>
            <p className="pzc-muted">Si conoces una, regístrala en un par de pasos y los equipos la van a encontrar.</p>
            <div className="pzc-row">
              <Link to={ROUTES.venuesNew} className="pzc-cta">
                Registrar una cancha
              </Link>
              {comuna !== 'team' ? (
                <button type="button" className="pzc-secondary" onClick={() => sel.setComuna('team')}>
                  Ver todas las comunas
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {showScene ? (
          // SCRUM-119: el hueco del aviso está reservado siempre, así su aparición no empuja la escena.
          <div className="pzc-more-slot" data-testid="pzc-more-slot">
            {sel.moreError ? (
              <p role="alert" className="pzc-more-error">
                No pudimos cargar más canchas. Sigue avanzando para reintentar.
              </p>
            ) : null}
          </div>
        ) : null}
        {showScene ? (
          <CoverflowScene
            venues={venues}
            total={total}
            idx={idx}
            onIdx={setIdx}
            onChoose={choose}
            onEnd={() => void goEnd()}
            phase={sel.phase}
            busy={transitioning}
            pico={pico}
            onSkipPico={() => enteringVenue && openDetail(enteringVenue, true)}
            sport={sport}
            viewportW={viewportW}
          />
        ) : null}

        {showSingle ? (
          <div className="pzc-single" style={{ minHeight: stageH }}>
            <button
              type="button"
              className="pzc-single__card"
              data-active="1"
              aria-label={venueLabel(venues[0])}
              style={{
                width: W,
                height: H,
                transform: singleEnter ? 'scale(1.06)' : 'none',
                transition: is3d ? 'transform 500ms cubic-bezier(.34,1.35,.5,1)' : 'none',
              }}
              onClick={() => choose(venues[0])}
            >
              <TarjetaCancha dim={false} tilt={singleEnter ? PICO_TILT : 0} card={cardOf(venues[0], sport)} />
            </button>
            <p className="pzc-counter" aria-hidden="true">
              1 de 1
            </p>
          </div>
        ) : null}

        {showGrid ? (
          <>
            <ul className="pzc-grid" aria-label="Canchas" style={{ ['--pzc-grid-min' as string]: `${wide ? 240 : 150}px` }}>
              {venues.map((v) => (
                <li key={v.id}>
                  <button
                    type="button"
                    className="pzc-grid__card"
                    data-active={v.id === returnTo ? '1' : undefined}
                    aria-label={venueLabel(v)}
                    onClick={() => choose(v)}
                  >
                    <TarjetaCancha dim={false} card={cardOf(v, sport)} />
                  </button>
                </li>
              ))}
            </ul>
            {sel.moreError ? (
              <p role="alert" className="pzc-more-error">
                No pudimos cargar más canchas. Revisa tu conexión y vuelve a intentar.
              </p>
            ) : null}
            {venues.length < total ? (
              <div className="pzc-more">
                <button type="button" className="pzc-secondary" disabled={loadingMore} onClick={() => void loadMore()}>
                  {loadingMore ? 'Cargando…' : `Ver más canchas (${venues.length} de ${total})`}
                </button>
              </div>
            ) : null}
          </>
        ) : null}
      </section>

      {ready && total > 0 ? (
        <div className="pzc-dock">
          <div className="pzc-dock__inner">
            <Link to={ROUTES.venuesNew} className="pzc-secondary" data-grow={!(is3d || total === 1) ? '' : undefined}>
              Registrar cancha
            </Link>
            {(is3d || total === 1) && activeVenue && !transitioning ? (
              <button type="button" className="pzc-cta pzc-dock__primary" onClick={() => choose(total === 1 ? venues[0] : activeVenue)}>
                Ver cancha
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </main>
  )
}

function cardOf(v: VenueSummary, sport: (typeof SPORT_TOKENS)[number]) {
  return {
    name: v.name,
    comuna: comunaLabel(v),
    sports: v.sports,
    inTeam: Boolean(v.inTeamComunas),
    sport: illustrationSport(v, sport),
    photo: v.photos[0],
  }
}
