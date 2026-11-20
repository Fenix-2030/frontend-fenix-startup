import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ConfirmModal } from '../components/ConfirmModal'
import { ROUTES, newMatchPath, venueEditPath, venuePricePath } from '../constants/routes'
import type { SportToken } from '../constants/sports'
import { useAuth } from '../context/auth-context'
import { useToast } from '../context/toast-context'
import { Cancha } from '../features/canchas/Cancha'
import { PrecioResumen } from '../features/canchas/PrecioResumen'
import { toVenuePrice } from '../features/canchas/precio'
import { forgetSelectorList, getSelectorMemory } from '../features/canchas/selectorMemory'
import type { VenueNavState } from '../features/canchas/selectorMemory'
import { useMotionMode } from '../features/canchas/useMotionMode'
import { NO_COMUNA, SPORT_CHIP, comunaLabel } from '../features/canchas/venueText'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { listTeams } from '../services/teams'
import type { TeamSummary } from '../services/teams'
import { archiveVenue, getVenue } from '../services/venues'
import type { VenueDetail as VenueDetailType } from '../services/venues'
import { errorMessage } from '../utils/errors'
import { decodeJwtSubject } from '../utils/jwt'
import { mapsUrl, playPlan } from '../features/canchas/detailPlan'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/canchas/precio.css'

const SPORT_NAME: Record<SportToken, string> = { futbol: 'fútbol', basquetbol: 'básquet', otro: 'otro deporte' }

/**
 * Wrapper con `key={venueId}`: al navegar de una cancha a otra con el componente montado
 * se remonta la vista (vuelve a "cargando", sin restos de la cancha anterior ni de su
 * modal/errores); las respuestas tardías de la anterior las descarta el AbortController.
 */
export function VenueDetail() {
  const { venueId } = useParams()
  return <VenueDetailView key={venueId} venueId={venueId} />
}

/**
 * SCRUM-118 · Detalle "Marquesina" (SPEC SCRUM-74 §6, dirección 1a): marquesina amarilla con
 * el nombre y la cancha rasante, galería con fallback, dirección, "Cómo llegar", deportes,
 * acciones del dueño (se conservan) y el CTA "Jugar aquí" (§9).
 */
function VenueDetailView({ venueId }: { venueId: string | undefined }) {
  const { user, accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const is3d = useMotionMode() === '3d'
  const fromPico = Boolean((location.state as VenueNavState | null)?.enter)

  const [venue, setVenue] = useState<VenueDetailType | null>(null)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'notfound' | 'error'>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retryKey, setRetryKey] = useState(0)
  // Memoria del selector de ESTE usuario (vacía si es de otro): equipos y deporte elegido.
  const [saved] = useState(() => getSelectorMemory(user?.id))
  const [teams, setTeams] = useState<TeamSummary[] | null>(() => saved.teams)
  const [screen, setScreen] = useState<'detail' | 'team'>('detail')
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [archiveError, setArchiveError] = useState<string | null>(null)
  // Título: se revela con clip-path al llegar desde el momento pico (solo en 3D).
  const [revealed, setRevealed] = useState(!(fromPico && is3d))
  const titleRef = useRef<HTMLHeadingElement>(null)
  const teamTitleRef = useRef<HTMLHeadingElement>(null)

  // SPEC §5.4: el detalle abre arriba (desde una grilla 2D ya scrolleada, por ejemplo).
  useEffect(() => {
    window.scrollTo?.(0, 0)
  }, [venueId])

  // Pantalla intermedia "Arma tu equipo": foco a su título al entrar (una vez).
  useEffect(() => {
    if (screen === 'team') teamTitleRef.current?.focus({ preventScroll: true })
  }, [screen])

  useEffect(() => {
    if (venueId === undefined || accessToken === null) return undefined
    const controller = new AbortController()
    getVenue(venueId, accessToken, controller.signal)
      .then((data) => {
        setVenue(data)
        setLoadState('ready')
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) return
        if (error instanceof ApiError && error.status === 404) {
          setLoadState('notfound')
          return
        }
        setLoadError(errorMessage(error, 'No pudimos cargar la cancha.'))
        setLoadState('error')
      })
    return () => controller.abort()
  }, [venueId, accessToken, retryKey, logoutOn401])

  // Equipos: deciden "Jugar aquí" o "Arma tu equipo para jugar aquí". Si fallan, "Jugar aquí"
  // lleva a proponer sin equipo preseleccionado (NewMatch los pide).
  useEffect(() => {
    if (accessToken === null) return undefined
    const controller = new AbortController()
    listTeams(accessToken, controller.signal)
      .then((list) => setTeams(list))
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) return
        setTeams(null) // Sin equipos confiables: "Jugar aquí" sin equipo preseleccionado.
      })
    return () => controller.abort()
  }, [accessToken, logoutOn401])

  // Foco al título al entrar y revelado del nombre (380 ms).
  useEffect(() => {
    if (loadState !== 'ready' || screen !== 'detail') return undefined
    titleRef.current?.focus({ preventScroll: true })
    if (revealed) return undefined
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setRevealed(true)))
    return () => cancelAnimationFrame(raf)
  }, [loadState, screen, revealed])

  function retry() {
    setLoadState('loading')
    setLoadError(null)
    setRetryKey((k) => k + 1)
  }

  function back() {
    const state: VenueNavState = { returnTo: venueId }
    navigate(ROUTES.venues, { state })
  }

  async function handleArchive(): Promise<void> {
    if (accessToken === null || venue === null || archiving) return
    setArchiving(true)
    setArchiveError(null)
    try {
      await archiveVenue(venue.id, accessToken)
      forgetSelectorList()
      showToast('Cancha archivada')
      navigate(ROUTES.venues)
    } catch (error) {
      if (logoutOn401(error)) return
      // Como en equipos: se cierra el modal en fallo; el aviso de error queda visible.
      setArchiveOpen(false)
      setArchiveError(errorMessage(error, 'No pudimos archivar la cancha.'))
      setArchiving(false)
    }
  }

  const backButton = (
    <button type="button" className="pzc-backbtn" onClick={back}>
      <span aria-hidden="true">←</span> Volver a las canchas
    </button>
  )

  if (loadState === 'loading') {
    return (
      <main className="pz-app pzc">
        <section className="pzc-detail">
          {backButton}
          <div className="pzc-marquee" aria-hidden="true" data-loading="">
            <div className="pzc-marquee__text">
              <div className="pzc-skel__line" />
            </div>
          </div>
          <p className="pzc-muted" role="status" aria-label="Cargando cancha">
            Cargando cancha…
          </p>
        </section>
      </main>
    )
  }

  if (loadState === 'notfound' || (loadState === 'ready' && venue === null)) {
    return (
      <main className="pz-app pzc">
        <section className="pzc-detail">
          {backButton}
          <div className="pzc-box">
            <h1 role="alert" className="pzc-h2">
              No encontramos esta cancha
            </h1>
            <Link to={ROUTES.venues} className="pzc-cta">
              Volver a canchas
            </Link>
          </div>
        </section>
      </main>
    )
  }

  if (loadState === 'error' || venue === null) {
    return (
      <main className="pz-app pzc">
        <section className="pzc-detail">
          {backButton}
          <div role="alert" className="pzc-box">
            <h1 className="pzc-h2">No pudimos cargar la cancha</h1>
            <p className="pzc-muted">{loadError}</p>
            <button type="button" className="pzc-cta" onClick={retry}>
              Reintentar
            </button>
          </div>
        </section>
      </main>
    )
  }

  // Identidad: user del login o, tras boot por refresh (user null), el sub del JWT.
  const myUserId = user?.id ?? decodeJwtSubject(accessToken ?? '')
  const isOwner = myUserId !== null && myUserId === venue.owner.id
  const plan = playPlan(venue, teams, saved.sport)
  const comuna = comunaLabel(venue)
  const hasLatLng = venue.lat !== null && venue.lng !== null
  // SCRUM-223: sin `price` en la respuesta (backend anterior), en `null` o ilegible, no se muestra nada.
  const price = toVenuePrice(venue.price)

  if (screen === 'team' && plan.kind === 'team') {
    return (
      <main className="pz-app pzc">
        <section className="pzc-detail pzc-detail--narrow" aria-labelledby="team-title">
          <button type="button" className="pzc-backbtn" onClick={() => setScreen('detail')}>
            <span aria-hidden="true">←</span> Volver a la cancha
          </button>
          <p className="pzc-eyebrow pzc-detail__eyebrow">Tu plantel</p>
          <h1 id="team-title" className="pzc-h1" tabIndex={-1} ref={teamTitleRef}>
            Arma tu equipo de {SPORT_NAME[plan.sport]}
          </h1>
          <p className="pzc-muted pzc-detail__lead">
            Para proponer un partido en {venue.name} tienes que ser capitán de un equipo de {SPORT_NAME[plan.sport]}. Arma
            tu plantel y vuelve a desafiar desde aquí.
          </p>
        </section>
        <div className="pzc-dock">
          <div className="pzc-dock__inner pzc-dock__inner--narrow">
            <Link to={ROUTES.teamsNew} className="pzc-cta pzc-dock__primary">
              Armar mi equipo
            </Link>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="pz-app pzc" data-mode={is3d ? '3d' : '2d'}>
      <section className="pzc-detail" aria-labelledby="venue-title">
        {backButton}

        <div className="pzc-marquee">
          <div className="pzc-marquee__text">
            <p className="pzc-marquee__comuna">{comuna}</p>
            <h1
              id="venue-title"
              ref={titleRef}
              tabIndex={-1}
              className="pzc-marquee__name"
              style={{ clipPath: revealed ? 'inset(0 0 0 0)' : 'inset(0 100% 0 0)' }}
            >
              {venue.name}
            </h1>
            {venue.archived ? <span className="pzc-archived">Archivada</span> : null}
          </div>
          <div className="pzc-marquee__court" aria-hidden="true">
            <div className="pzc-marquee__tilt">
              <Cancha sport={plan.sport} />
            </div>
          </div>
        </div>

        <div className="pzc-detail__grid">
          <Gallery venue={venue} sport={plan.sport} smooth={is3d} />

          <div className="pzc-detail__info">
            <div>
              <h2 className="pzc-eyebrow">Dirección</h2>
              <p className="pzc-address">{venue.address}</p>
              <p className="pzc-muted pzc-tight">
                {comuna === NO_COMUNA ? venue.city : `${comuna} · ${venue.city}`}
              </p>
            </div>
            <div className="pzc-maps">
              <a
                className="pzc-maps__link"
                href={mapsUrl(venue)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Cómo llegar a ${venue.name} (abre Google Maps en otra pestaña)`}
              >
                Cómo llegar <span aria-hidden="true">↗</span>
              </a>
              <p className="pzc-note">
                {hasLatLng ? 'Abre Google Maps con la ubicación marcada.' : 'Abre Google Maps buscando la dirección.'}
              </p>
            </div>
            <div>
              <h2 className="pzc-eyebrow">Deportes</h2>
              <ul className="pzc-sports">
                {venue.sports.map((s) => (
                  <li key={s}>
                    {s === 'basquetbol' ? <span className="pzc-dot" aria-hidden="true" /> : null}
                    {SPORT_CHIP[s]}
                  </li>
                ))}
              </ul>
            </div>
            {price ? (
              <div>
                <h2 className="pzc-eyebrow">Precio</h2>
                <div className="pzq-detail">
                  <PrecioResumen perHour={price.perHour} format={price.format} note={price.note} />
                </div>
              </div>
            ) : null}
            <div className="pzc-owner">
              <p className="pzc-note">Publicada por {venue.owner.nombre}</p>
              {isOwner && !venue.archived ? (
                <div className="pzc-row pzc-row--start">
                  <Link to={venueEditPath(venue.id)} className="pzc-secondary pzc-secondary--sm">
                    Editar
                  </Link>
                  <Link to={venuePricePath(venue.id)} className="pzc-secondary pzc-secondary--sm">
                    Precio
                  </Link>
                  <button
                    type="button"
                    className="pzc-danger"
                    onClick={() => {
                      setArchiveOpen(true)
                      setArchiveError(null)
                    }}
                    disabled={archiving}
                  >
                    Archivar
                  </button>
                </div>
              ) : null}
              {archiveError ? (
                <p role="alert" className="pzc-inline-error">
                  {archiveError}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* Cancha archivada: sin CTA para jugar (decisión por defecto, pendiente de confirmar por el PO). */}
      {!venue.archived ? (
        <div className="pzc-dock">
          <div className="pzc-dock__inner pzc-dock__inner--narrow">
            {plan.kind === 'team' ? (
              <button type="button" className="pzc-cta pzc-dock__primary" onClick={() => setScreen('team')}>
                Arma tu equipo para jugar aquí
              </button>
            ) : (
              <Link to={newMatchPath(plan.teamId ?? undefined, venue.id)} className="pzc-cta pzc-dock__primary">
                Jugar aquí
              </Link>
            )}
          </div>
        </div>
      ) : null}

      {archiveOpen ? (
        <ConfirmModal
          title="Archivar cancha"
          message="La cancha se archivará y no aparecerá en los listados."
          confirmLabel="Archivar"
          danger
          busy={archiving}
          onConfirm={() => void handleArchive()}
          onCancel={() => setArchiveOpen(false)}
        />
      ) : null}
    </main>
  )
}

/** Galería con scroll-snap (SPEC §6); sin fotos o con una rota, ilustración del deporte. */
function Gallery({ venue, sport, smooth }: { venue: VenueDetailType; sport: SportToken; smooth: boolean }) {
  const [pos, setPos] = useState(0)
  const [failed, setFailed] = useState<Record<number, boolean>>({})
  const ref = useRef<HTMLDivElement>(null)
  const photos = venue.photos
  const many = photos.length > 1

  function go(i: number) {
    const el = ref.current
    if (!el) return
    const next = Math.max(0, Math.min(photos.length - 1, i))
    // jsdom no implementa scrollTo en elementos: se actualiza la posición igual.
    if (typeof el.scrollTo === 'function') el.scrollTo({ left: next * el.clientWidth, behavior: smooth ? 'smooth' : 'auto' })
    setPos(next)
  }

  return (
    <div role="region" aria-roledescription="galería" aria-label={`Fotos de ${venue.name}`} className="pzc-gallery">
      <div
        ref={ref}
        className="pzc-gallery__track"
        onScroll={(e) => {
          const el = e.currentTarget
          const g = Math.round(el.scrollLeft / Math.max(1, el.clientWidth))
          if (g !== pos) setPos(g)
        }}
      >
        {photos.length === 0 ? (
          <Slide sport={sport} caption="Aún no hay fotos de esta cancha" />
        ) : (
          photos.map((src, i) =>
            failed[i] ? (
              <Slide key={src + i} sport={sport} caption="No pudimos cargar esta foto" />
            ) : (
              <div key={src + i} className="pzc-gallery__slide">
                <img
                  src={src}
                  alt={`Foto ${i + 1} de ${photos.length}`}
                  loading="lazy"
                  decoding="async"
                  onError={() => setFailed((f) => ({ ...f, [i]: true }))}
                />
              </div>
            ),
          )
        )}
      </div>
      {many ? (
        <div className="pzc-gallery__nav">
          <button type="button" className="pzc-arrow" aria-label="Foto anterior" onClick={() => go(pos - 1)}>
            ←
          </button>
          <p aria-live="polite" className="pzc-counter">
            Foto {pos + 1} de {photos.length}
          </p>
          <button type="button" className="pzc-arrow" aria-label="Foto siguiente" onClick={() => go(pos + 1)}>
            →
          </button>
        </div>
      ) : null}
    </div>
  )
}

function Slide({ sport, caption }: { sport: SportToken; caption: string }) {
  return (
    <div className="pzc-gallery__slide pzc-gallery__slide--ill">
      <div className="pzc-gallery__ill" aria-hidden="true">
        <Cancha sport={sport} />
      </div>
      <p className="pzc-gallery__caption">{caption}</p>
    </div>
  )
}
