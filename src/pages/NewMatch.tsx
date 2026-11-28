import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/desafios/bandeja.css'
import '../features/desafios/lanzar.css'
import '../features/desafios/cuando.css'
import '../features/gestion/gestion.css'
import { track } from '../analytics/events'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { LoadingSkeleton } from '../components/LoadingSkeleton'
import { MATCH_DAY_ID, MATCH_DURATION_ID, MATCH_START_ID, MatchSlotPicker } from '../components/MatchSlotPicker'
import { MatchVenuePicker } from '../components/MatchVenuePicker'
import { RivalPicker } from '../components/RivalPicker'
import { NEW_MATCH_DAY_PARAM, NEW_MATCH_SLOT_PARAM, ROUTES, matchCallupPath } from '../constants/routes'
import { SPORT_LABELS } from '../constants/teams'
import { useAuth } from '../context/auth-context'
import { formatCLP, toVenuePrice } from '../features/canchas/precio'
import { useMotionMode } from '../features/canchas/useMotionMode'
import { ConvocarPaso } from '../features/gestion/ConvocarPaso'
import { EnviadoEscena, EnviadoEstado } from '../features/gestion/EnviadoEscena'
import { MURO_LINK_LABEL } from '../features/gestion/enviado'
import { RivalFicha } from '../features/gestion/RivalFicha'
import {
  CALLUP_FAILED_TEXT,
  CALLUP_LINK_LABEL,
  CALLUP_NEXT_LABEL,
  CALLUP_NOW_LABEL,
  CALLUP_PICK_HOUR_TEXT,
  DESK_MESSAGE_TITLE,
  DESK_TITLE,
  MESSAGE_LABEL,
  MESSAGE_LENGTH_ERROR,
  MESSAGE_MAX,
  MESSAGE_OFFENSIVE_ERROR,
  PLAN_BOOKING_TEXT,
  PLAN_EMPTY_TEXT,
  PLAN_LATER_TEXT,
  PLAN_NOTE,
  PLAN_TITLE,
  ROSTER_MIN,
  SENDING_LABEL,
  SEND_LABEL,
  availableIds,
  callupSavedText,
  callupTitle,
  cyclePick,
  messageLength,
  messageToSend,
  missingLine,
  pickCounts,
  planCallupText,
  planCostText,
  planNoticeText,
  preselect,
  rosterOf,
  selectionOf,
} from '../features/gestion/convocar'
import type { Picks } from '../features/gestion/convocar'
import { crewAt, crewContext, dayCrew, pendingFrom, toCrew, venueCost, weekdayName } from '../features/gestion/gestion'
import {
  useHeadToHead,
  useReceivedChallenges,
  useRosterState,
  useTeamAvailabilityState,
} from '../features/gestion/useGestion'
import { bestDay, playersNeeded, weekAhead } from '../features/panel/panel'
import { CartelEnVivo } from '../features/desafios/CartelEnVivo'
import { CartelMini } from '../features/desafios/CartelMini'
import { DAY_DEBOUNCE_MS } from '../features/desafios/cuando'
import { LazyComunaPicker, LazyConfirmModal } from '../features/desafios/lazyPieces'
import { PieceBoundary } from '../components/PieceBoundary'
import {
  BLOCK_ERROR,
  DATE_GONE_ERROR,
  NOT_CAPTAIN_ERROR,
  NOT_FOUND_ERROR,
  OFFLINE_ERROR,
  OWN_TEAM_ERROR,
  RETIRED_TEXT,
  REVIEW_NOTE,
  SENT_NOTE,
  SPORT_ERROR,
  STEP_TITLES,
  challengeDayBounds,
  challengeTeams,
  defaultTeam,
  presetRematchFrom,
  presetRival,
  rematchNotCaptainText,
  validateSlot,
  nextFreeSlot,
  presetBlock,
  presetDay,
  sentTitle,
  takenText,
} from '../features/desafios/lanzar'
import type { DaySlot, SlotGroupId } from '../utils/matchSlots'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { useMediaQuery } from '../landing/pizarra/useMediaQuery'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { useVenueOccupancy } from '../hooks/useVenueOccupancy'
import { ApiError } from '../services/api'
import { saveCallup } from '../services/callup'
import { COMUNAS_COUNT_ERROR, COMUNAS_MAX } from '../services/comunas'
import { cancelMatch, createMatch } from '../services/matches'
import { listTeams, updateTeam } from '../services/teams'
import type { RivalTeam, TeamSummary } from '../services/teams'
import { getVenue } from '../services/venues'
import type { VenueDetail, VenueSummary } from '../services/venues'
import { errorMessage } from '../utils/errors'
import { isConflictError } from '../utils/matchCancellation'
import {
  BACKEND_START_HORIZON_MESSAGE,
  BACKEND_START_WINDOW_MESSAGE,
  END_BEFORE_START_ERROR,
  MATCH_DEFAULT_DURATION_MINUTES,
  START_HORIZON_ERROR,
} from '../utils/matchSchedule'
import { buildDaySlots, formatSantiagoRange, slotEnd } from '../utils/matchSlots'

type Step = 'rival' | 'venue' | 'slot' | 'callup' | 'review'
const STEP_ORDER: readonly Step[] = ['rival', 'venue', 'slot', 'callup', 'review']
/** SCRUM-237 · Qué pasó con la convocatoria al enviar: sin plantel, para después, guardada o falló. */
type SentCallup = 'none' | 'later' | 'saved' | 'failed'

export const NOT_CAPTAIN_MESSAGE = 'Necesitas ser capitán de un equipo para proponer partidos'
export const RIVAL_REQUIRED_ERROR = 'Elige un equipo rival'
export const VENUE_REQUIRED_ERROR = 'Elige una cancha'
/** Mensajes 404 exactos de `POST /api/matches` (backend `src/modules/matches/service.ts`). */
export const VENUE_NOT_FOUND_MESSAGE = 'Cancha no encontrada'
export const TEAM_NOT_FOUND_MESSAGE = 'Equipo no encontrado'
const TEAMS_LOAD_ERROR = 'No pudimos cargar tus equipos.'
const SUBMIT_FALLBACK_ERROR = 'No pudimos lanzar el desafío. Intenta de nuevo en unos minutos.'
const COMUNAS_SAVE_FALLBACK_ERROR = 'No pudimos guardar las comunas. Intenta de nuevo.'
const RETIRE_FALLBACK_ERROR = 'No pudimos retirar el desafío. Intenta de nuevo.'
// SCRUM-208: errores de carga de las piezas diferidas (red caída o deploy nuevo).
const RETIRE_MODAL_CHUNK_ERROR =
  'No pudimos abrir la confirmación. Revisa tu conexión y vuelve a tocar "Retirar desafío".'
const COMUNAS_CHUNK_ERROR = 'No pudimos cargar el selector de comunas. Revisa tu conexión.'
const RETIRE_CONFLICT_ERROR = 'Este desafío ya cambió de estado. Revísalo en tus desafíos.'
/** Duración del vuelo del cartel (SPEC §3). */
export const FLIGHT_MS = 560

const STEP_HEADING_ID = 'new-match-step-heading'
/** SCRUM-240 · Desde este ancho el flujo es una sola página: los pasos como secciones y el plan al costado. */
export const WIDE_QUERY = '(min-width: 1024px)'
/** Título de la sección de un paso en la página única (ahí recibe el foco al volver con un error). */
function sectionHeadingId(step: Step): string {
  return `new-match-section-${step}`
}

/** En la página única cada paso es una sección con su título; en el flujo por pasos, solo su contenido. */
function StepSection({ wide, id, title, children }: { wide: boolean; id: string; title: string; children: ReactNode }) {
  if (!wide) return <>{children}</>
  return (
    <section className="pzg-desk__section" aria-labelledby={id}>
      <h2 id={id} tabIndex={-1} className="pzg-desk__title">
        {title}
      </h2>
      {children}
    </section>
  )
}
const SENT_HEADING_ID = 'new-match-sent-heading'
/** SCRUM-157: "Reintentar" del aviso general (sin red); recibe el foco tras el error. */
const RETRY_BUTTON_ID = 'new-match-retry'
const COMUNAS_INPUT_ID = 'team-comunas'
const MESSAGE_ID = 'challenge-message'
const MESSAGE_ERROR_ID = 'challenge-message-error'
const MESSAGE_COUNT_ID = 'challenge-message-count'
/** Código del 422 de moderación de `POST /api/matches` (SCRUM-233). */
const OFFENSIVE_CODE = 'OFFENSIVE_CONTENT'
const SENT_PATH = `${ROUTES.matches}?tab=enviados`

type FieldKey = 'comunaIds' | 'rivalTeamId' | 'venueId' | 'day' | 'startAt' | 'endAt' | 'message'
type FieldErrors = Partial<Record<FieldKey, string>>

/** Campo del BE (400 errors[]) → paso, elemento a enfocar y campo donde se muestra. */
const FIELD_STEPS: Record<string, { step: Step; focus: string; key: FieldKey | null }> = {
  proposerTeamId: { step: 'rival', focus: STEP_HEADING_ID, key: null },
  rivalTeamId: { step: 'rival', focus: STEP_HEADING_ID, key: 'rivalTeamId' },
  venueId: { step: 'venue', focus: STEP_HEADING_ID, key: 'venueId' },
  sport: { step: 'venue', focus: STEP_HEADING_ID, key: 'venueId' },
  startAt: { step: 'slot', focus: MATCH_START_ID, key: 'startAt' },
  endAt: { step: 'slot', focus: MATCH_DURATION_ID, key: 'endAt' },
  message: { step: 'review', focus: MESSAGE_ID, key: 'message' },
}

/** Mensajes técnicos del BE para fechas ("startAt debe ser una fecha ISO 8601…"): no se muestran. */
const TECHNICAL_SCHEDULE_MESSAGE = /startAt|endAt|ISO 8601/

type TeamsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; teams: TeamSummary[] }

/**
 * /partidos/nuevo — El Desafío, dirección A "Pizarra" (SCRUM-80, SPEC SCRUM-78): un paso por
 * decisión (rival → cancha → horario → convocatoria) con el cartel que se arma en vivo, revisión y envío
 * ("el cartel sale disparado"). Con `?venueId=` (SCRUM-118) se salta la cancha.
 */
export function NewMatch() {
  const { accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const mode = useMotionMode()
  const wide = useMediaQuery(WIDE_QUERY)
  const [searchParams] = useSearchParams()
  const presetTeamId = searchParams.get('teamId')
  const presetVenueId = searchParams.get('venueId')

  const [teamsState, setTeamsState] = useState<TeamsState>({ status: 'loading' })
  const [teamsRetry, setTeamsRetry] = useState(0)
  const [teamId, setTeamId] = useState('')
  const [comunasOpen, setComunasOpen] = useState(false)
  const [comunaDraft, setComunaDraft] = useState<string[]>([])
  const [savingComunas, setSavingComunas] = useState(false)
  const [comunasVersion, setComunasVersion] = useState(0)
  // SCRUM-198: "Pedir la revancha" llega con el rival en `state` (y la cancha en `?venueId=`).
  const { state: navState } = useLocation()
  const [rival, setRival] = useState<RivalTeam | null>(() => presetRival(navState))
  // SCRUM-199: la revancha sale del equipo que jugó; si no lo capitaneo, se explica (no se cambia de equipo).
  const [rematchFrom] = useState(() => presetRematchFrom(navState))
  const [venueChoice, setVenue] = useState<VenueSummary | null>(null)
  const [presetVenue, setPresetVenue] = useState<VenueDetail | null>(null)
  const [forceVenueStep, setForceVenueStep] = useState(false)
  const [bounds] = useState(() => challengeDayBounds())
  // SCRUM-234: el panel del capitán abre el flujo en el día (y la franja) con más gente disponible.
  const [dayKey, setDayKey] = useState(() => presetDay(searchParams.get(NEW_MATCH_DAY_PARAM), bounds))
  // SCRUM-236: sin `?dia=`, el flujo parte en el día con más gente apenas llega la disponibilidad
  // (una sola vez y solo si la persona todavía no eligió día ni hora).
  const [dayAuto, setDayAuto] = useState<'pending' | 'done'>(() =>
    searchParams.get(NEW_MATCH_DAY_PARAM) === null ? 'pending' : 'done',
  )
  const [duration, setDuration] = useState<number>(MATCH_DEFAULT_DURATION_MINUTES)
  const [startIso, setStartIso] = useState('')
  /** SCRUM-165: inicio que se trajo del día anterior; se borra si en el día nuevo está tomado. */
  const [carriedStart, setCarriedStart] = useState<string | null>(null)
  /** Pestaña Mañana/Tarde/Noche que eligió la persona (`null` = la de por defecto). */
  const [blockChoice, setBlockChoice] = useState<SlotGroupId | null>(() =>
    presetBlock(searchParams.get(NEW_MATCH_SLOT_PARAM)),
  )
  // SCRUM-237: `null` = la convocatoria sugerida (los que pueden a esa hora); deja de seguirla
  // apenas el capitán toca una ficha o confirma el paso.
  const [picks, setPicks] = useState<Picks | null>(null)
  /** Solo se guarda una convocatoria que el capitán vio y confirmó en su paso. */
  const [callupChoice, setCallupChoice] = useState<'unseen' | 'ready' | 'later'>('unseen')
  const [message, setMessage] = useState('')
  // SCRUM-240 · Página única: cada sección se pinta cuando lo de arriba ya tiene su alto final
  // (rivales, disponibilidad, plantel y canchas resueltos), para que nada se corra al cargar.
  const [rivalsSettled, setRivalsSettled] = useState(false)
  const [venuesSettled, setVenuesSettled] = useState(false)
  const markRivalsSettled = useCallback(() => setRivalsSettled(true), [])
  const markVenuesSettled = useCallback(() => setVenuesSettled(true), [])
  const [step, setStep] = useState<Step>('rival')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [generalError, setGeneralError] = useState<{ text: string; retry?: boolean } | null>(null)
  /** 409 al lanzar: la hora tomada y la cancha, para sugerir la siguiente libre. */
  const [conflict, setConflict] = useState<{ venueName: string; takenIso: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [flying, setFlying] = useState(false)
  const [flightDone, setFlightDone] = useState(false)
  const [created, setCreated] = useState<{
    id: string
    rivalName: string
    /** Escudos de la escena de "Enviado" (SCRUM-239). */
    team: { name: string; logoUrl: string | null }
    rival: { name: string; logoUrl: string | null }
    callup: SentCallup
    convened: number
  } | null>(null)
  const [retire, setRetire] = useState<'idle' | 'confirm' | 'busy' | 'done' | 'blocked'>('idle')
  const [retireError, setRetireError] = useState<string | null>(null)
  /** Respaldo del foco al cerrar "¿Retirar este desafío?" si el botón ya no existe (SPEC §7). */
  const sentHeadingRef = useRef<HTMLHeadingElement>(null)
  const [focusRequest, setFocusRequest] = useState<{ target: string } | null>(null)
  // SCRUM-129: equipos y cancha preseleccionada llegan en paralelo; el equipo por defecto se
  // decide con lo que haya llegado, hasta que la persona elige equipo o rival.
  const autoTeam = useRef<{ teams: TeamSummary[] | null; venue: VenueDetail | null; touched: boolean }>({
    teams: null,
    venue: null,
    touched: false,
  })

  useEffect(() => {
    if (accessToken === null) {
      return undefined
    }
    const controller = new AbortController()
    listTeams(accessToken, controller.signal)
      .then((teams) => {
        if (controller.signal.aborted) {
          return
        }
        const captainTeams = challengeTeams(
          teams.filter((team) => team.myRole === 'capitan'),
          rematchFrom,
        )
        setTeamsState({ status: 'ready', teams: captainTeams })
        autoTeam.current.teams = captainTeams
        const preset = defaultTeam(captainTeams, presetTeamId, autoTeam.current.venue)
        if (preset && !autoTeam.current.touched) {
          setTeamId(preset.id)
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) {
          return
        }
        setTeamsState({ status: 'error', message: errorMessage(error, TEAMS_LOAD_ERROR) })
      })
    return () => controller.abort()
  }, [accessToken, presetTeamId, teamsRetry, logoutOn401, rematchFrom])

  // SCRUM-118: la cancha de `?venueId=` se lee una vez; si falla, se ignora (paso normal).
  useEffect(() => {
    if (accessToken === null || !presetVenueId) {
      return undefined
    }
    const controller = new AbortController()
    getVenue(presetVenueId, accessToken, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        setPresetVenue(data)
        const auto = autoTeam.current
        auto.venue = data
        const preset = auto.teams !== null && !auto.touched ? defaultTeam(auto.teams, presetTeamId, data) : undefined
        if (preset) setTeamId(preset.id)
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) logoutOn401(error)
      })
    return () => controller.abort()
  }, [accessToken, presetVenueId, presetTeamId, logoutOn401])

  useEffect(() => {
    if (focusRequest) {
      document.getElementById(focusRequest.target)?.focus()
    }
  }, [focusRequest])

  // El vuelo del cartel dura FLIGHT_MS; el "enviado" espera a que termine (o al 2D).
  useEffect(() => {
    if (!flying) {
      return undefined
    }
    const timer = window.setTimeout(() => setFlightDone(true), FLIGHT_MS)
    return () => window.clearTimeout(timer)
  }, [flying])

  const sentVisible = created !== null && (flightDone || mode === '2d')
  useEffect(() => {
    if (sentVisible) {
      document.getElementById(SENT_HEADING_ID)?.focus()
      // SCRUM-208: el modal de "Retirar desafío" empieza a bajar apenas se ve la pantalla "enviado".
      void LazyConfirmModal.preload()
    }
  }, [sentVisible])

  const teams = teamsState.status === 'ready' ? teamsState.teams : []
  const team = teams.find((item) => item.id === teamId) ?? null
  // La cancha preseleccionada vale solo si es del deporte del equipo y no está archivada.
  const presetFits =
    presetVenue !== null && team !== null && !presetVenue.archived && presetVenue.sports.includes(team.sport)
  const venue = venueChoice ?? (presetFits ? presetVenue : null)
  // SCRUM-237: el paso de convocatoria existe solo si la app conoce el plantel y hay a quién convocar.
  const rosterState = useRosterState(accessToken, team?.id ?? null)
  const roster = rosterOf(rosterState.value)
  const hasCallupStep = roster.length >= ROSTER_MIN
  const steps = STEP_ORDER.filter(
    (item) =>
      item !== 'review' &&
      (item !== 'venue' || !presetFits || venueChoice !== null || forceVenueStep) &&
      (item !== 'callup' || hasCallupStep),
  )

  // SCRUM-165: recorrer la tira de días con las flechas no dispara una petición por día.
  const occupancyDay = useDebouncedValue(dayKey, DAY_DEBOUNCE_MS)
  const { state: loadedOccupancy, reload: reloadOccupancy } = useVenueOccupancy(
    accessToken,
    (wide || step === 'slot' || step === 'review') && venue !== null ? venue.id : null,
    occupancyDay,
  )
  const occupancy = occupancyDay === dayKey ? loadedOccupancy : ({ status: 'loading' } as const)

  // Épica SCRUM-213 · datos de gestión. Cada uno es `null`/vacío mientras carga o si falla, y el
  // paso que lo usa se pinta entonces como la vista normal (SCRUM-212).
  const availabilityState = useTeamAvailabilityState(accessToken, team?.id ?? null)
  const teamAvailability = availabilityState.value
  const receivedChallenges = useReceivedChallenges(accessToken)
  const headToHead = useHeadToHead(accessToken, team?.id ?? null, rival?.id ?? null)

  if (accessToken === null) {
    return null // RequireAuth redirige; defensivo.
  }
  const token = accessToken
  const now = new Date()
  const blocks = occupancy.status === 'ready' ? occupancy.blocks : []
  // Un inicio que pasó a chocar (otra duración, ocupación recargada) o que ya pasó queda
  // deseleccionado, con su error de campo.
  const slotErrors = validateSlot(dayKey, startIso, duration, blocks, now, bounds)
  // SCRUM-165 (DECISIÓN del dueño): al cambiar de día la hora se conserva si sigue libre; si no, se
  // borra sin error de campo y el resumen vuelve a "Elige la hora de inicio". Se resuelve al llegar
  // la ocupación del día nuevo (ajuste de estado durante el render, sin efecto).
  if (carriedStart !== null && (carriedStart !== startIso || occupancy.status !== 'loading')) {
    if (carriedStart === startIso && occupancy.status === 'ready' && slotErrors.startAt !== undefined) {
      setStartIso('')
    }
    setCarriedStart(null)
  }
  const selectedStart = startIso !== '' && slotErrors.startAt === undefined ? startIso : ''
  const crew = toCrew(teamAvailability, team ? playersNeeded(team) : null)
  if (dayAuto === 'pending' && crew !== null) {
    setDayAuto('done')
    const best = bestDay(weekAhead(crew.availability, now))
    if (
      (step === 'rival' || step === 'venue') &&
      startIso === '' &&
      best !== null &&
      best.dayKey >= bounds.min &&
      best.dayKey <= bounds.max
    ) {
      if (best.dayKey !== dayKey) setDayKey(best.dayKey)
      // El bloque del horario abre en la franja con más gente, aunque el día ya fuera ese.
      if (blockChoice === null) setBlockChoice(presetBlock(best.slot))
    }
  }
  // Entre cuántos se reparte la cancha: los que pueden a la hora elegida o, sin hora, en la mejor
  // franja del día. `null` sin disponibilidad o si nadie puede.
  const selectedMinutes =
    selectedStart === '' ? null : (buildDaySlots(dayKey).find((slot) => slot.start.toISOString() === selectedStart)?.minutes ?? null)
  const sharePlayers =
    crew === null ? null : selectedMinutes !== null ? crewAt(crew, dayKey, selectedMinutes) : (dayCrew(crew, dayKey)?.count ?? null)
  const shareDay = weekdayName(dayKey)
  // SCRUM-237 · Convocatoria: la sugerida sale de quién marcó que puede a la hora elegida.
  const needed = team ? playersNeeded(team) : null
  const available = availableIds(crew, dayKey, selectedMinutes)
  const effectivePicks = picks ?? preselect(roster, available, needed)
  const callupCounts = pickCounts(roster, effectivePicks)
  // En el flujo por pasos solo cuenta la convocatoria que el capitán confirmó en su paso; en la
  // página única está siempre a la vista, así que cuenta salvo que la deje para después.
  const callupReady =
    hasCallupStep && (wide ? callupChoice !== 'later' : callupChoice === 'ready') && callupCounts.convened > 0

  /** SCRUM-236 · Costo de una cancha para este partido; `null` si no tiene precio. */
  function costOf(option: VenueSummary): ReactNode {
    const cost = venueCost(toVenuePrice(option.price), duration, sharePlayers)
    if (cost === null) return null
    const total = `${formatCLP(cost.total)} por ${duration} min`
    if (cost.perPlayer === null || cost.players === null || shareDay === null) return total
    return (
      <>
        <span className="pzg-cost__share">{formatCLP(cost.perPlayer)} c/u</span> entre{' '}
        {cost.players === 1 ? `el que puede el ${shareDay}` : `los ${cost.players} del ${shareDay}`} · {total}
      </>
    )
  }
  // SCRUM-238 · Cuota del plan: entre los convocados si la convocatoria está lista; si no, entre
  // los que pueden a esa hora. Con uno solo (o sin dato) va el total.
  const planPlayers = callupReady ? callupCounts.convened : sharePlayers
  const planBasis =
    planPlayers === null || planPlayers < 2
      ? null
      : callupReady
        ? `entre los ${planPlayers} convocados`
        : shareDay === null
          ? null
          : `entre los ${planPlayers} del ${shareDay}`
  const planCost = planCostText(venue ? venueCost(toVenuePrice(venue.price), duration, planPlayers) : null, planBasis)
  const sportLabel = team ? SPORT_LABELS[team.sport] : ''
  const venueName = venue?.name ?? null
  const stepIndex = steps.indexOf(step)
  // SCRUM-237/238: la convocatoria y la revisión (con el plan y el mensaje) necesitan el alto de la
  // pantalla, igual que el horario: bajo 1024 px va el cartel compacto.
  const compactCartel = !wide && (step === 'slot' || step === 'callup' || step === 'review')

  function clearError(key: FieldKey): void {
    setFieldErrors((current) => {
      if (current[key] === undefined) {
        return current
      }
      const next = { ...current }
      delete next[key]
      return next
    })
  }

  function goTo(next: Step, focus: string = STEP_HEADING_ID): void {
    setStep(next)
    // En la página única el "paso" es una sección: el foco va a su título.
    setFocusRequest({ target: wide && focus === STEP_HEADING_ID ? sectionHeadingId(next) : focus })
  }

  function openComunas(): void {
    if (team !== null) {
      setComunaDraft(team.comunas.map((comuna) => comuna.id))
    }
    setComunasOpen(true)
  }

  function selectTeam(id: string): void {
    autoTeam.current.touched = true
    setTeamId(id)
    // Otro equipo → otro deporte y otras comunas: el rival y la cancha elegidos ya no valen.
    setRival(null)
    setVenue(null)
    // Otro plantel: la convocatoria armada era del equipo anterior.
    setPicks(null)
    setCallupChoice('unseen')
    // Otros rivales y otras canchas: la página única vuelve a armarse sección por sección.
    setRivalsSettled(false)
    setVenuesSettled(false)
    setComunasOpen(false)
    setFieldErrors({})
    setGeneralError(null)
  }

  async function saveComunas(): Promise<void> {
    if (team === null || savingComunas) {
      return
    }
    if (comunaDraft.length < 1 || comunaDraft.length > COMUNAS_MAX) {
      setFieldErrors((current) => ({ ...current, comunaIds: COMUNAS_COUNT_ERROR }))
      setFocusRequest({ target: COMUNAS_INPUT_ID })
      return
    }
    setSavingComunas(true)
    try {
      const updated = await updateTeam(token, team.id, { comunaIds: comunaDraft })
      setTeamsState((current) =>
        current.status === 'ready'
          ? {
              status: 'ready',
              teams: current.teams.map((item) => (item.id === updated.id ? { ...item, comunas: updated.comunas } : item)),
            }
          : current,
      )
      setComunaDraft([])
      clearError('comunaIds')
      setComunasOpen(false)
      // Remonta el paso para pedir los rivales con las comunas nuevas.
      setComunasVersion((value) => value + 1)
      // SCRUM-129 (review PR #51): el formulario se desmonta; el foco va al título del paso.
      setFocusRequest({ target: STEP_HEADING_ID })
    } catch (error) {
      if (logoutOn401(error)) {
        return
      }
      const fieldError =
        error instanceof ApiError ? error.errors.find((item) => item.field === 'comunaIds')?.message : undefined
      setFieldErrors((current) => ({
        ...current,
        comunaIds: fieldError ?? errorMessage(error, COMUNAS_SAVE_FALLBACK_ERROR),
      }))
      setFocusRequest({ target: COMUNAS_INPUT_ID })
    } finally {
      setSavingComunas(false)
    }
  }

  function onDayChange(value: string): void {
    setDayAuto('done')
    // Otro día: se lleva la misma hora de pared (si existe ese día) y se confirma con su ocupación.
    const minutes = buildDaySlots(dayKey).find((slot) => slot.start.toISOString() === startIso)?.minutes
    const carried = minutes === undefined ? undefined : buildDaySlots(value).find((slot) => slot.minutes === minutes)
    const carriedIso = carried ? carried.start.toISOString() : ''
    setDayKey(value)
    setStartIso(carriedIso)
    setCarriedStart(carriedIso === '' ? null : carriedIso)
    setConflict(null)
    clearError('day')
    clearError('startAt')
  }

  function onStartChange(iso: string): void {
    setStartIso(iso)
    setConflict(null)
    clearError('startAt')
    clearError('endAt')
  }

  function onDurationChange(minutes: number): void {
    setDuration(minutes)
    setConflict(null)
    clearError('endAt')
    clearError('startAt')
  }

  /** Errores del horario y el elemento a enfocar (primero el día, luego el inicio). */
  function scheduleCheck(): { errors: FieldErrors; focus: string | null } {
    const errors: FieldErrors = { ...validateSlot(dayKey, startIso, duration, blocks, new Date(), bounds) }
    const focus = errors.day ? MATCH_DAY_ID : errors.startAt ? MATCH_START_ID : null
    return { errors, focus }
  }

  /** Errores de un paso (validación del cliente). */
  function stepErrors(target: Step): { errors: FieldErrors; focus: string | null } {
    if (target === 'rival' && rival === null) {
      return { errors: { rivalTeamId: RIVAL_REQUIRED_ERROR }, focus: STEP_HEADING_ID }
    }
    if (target === 'venue' && venue === null) {
      return { errors: { venueId: VENUE_REQUIRED_ERROR }, focus: STEP_HEADING_ID }
    }
    if (target === 'slot') {
      return scheduleCheck()
    }
    return { errors: {}, focus: null }
  }

  /** SCRUM-240 · Página única: valida todo en orden y lleva a la primera sección que falta. */
  function sendWide(): void {
    setGeneralError(null)
    for (const target of STEP_ORDER) {
      const { errors, focus } = stepErrors(target)
      if (focus !== null) {
        setFieldErrors(errors)
        goTo(target, focus)
        return
      }
    }
    void launch()
  }

  function goNext(): void {
    const { errors, focus } = stepErrors(step)
    setGeneralError(null)
    if (focus !== null) {
      setFieldErrors(errors)
      setFocusRequest({ target: focus })
      return
    }
    setFieldErrors({})
    if (step === 'callup') {
      // Lo que el capitán vio queda fijo: ya no sigue a la sugerida si después cambia el horario.
      setPicks(effectivePicks)
      setCallupChoice(callupCounts.convened > 0 ? 'ready' : 'later')
    }
    goTo(steps[stepIndex + 1] ?? 'review')
  }

  /** SCRUM-237 · "Convocar después": el desafío sale sin convocatoria (se arma en la página del partido). */
  function skipCallup(): void {
    setCallupChoice('later')
    setGeneralError(null)
    goTo('review')
  }

  function goBack(): void {
    setFieldErrors({})
    setGeneralError(null)
    setConflict(null)
    goTo(step === 'review' ? steps[steps.length - 1] : steps[stepIndex - 1])
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    // Enter en un input dispara el submit implícito del form: solo la revisión lanza. En la página
    // única (SCRUM-240) nunca: ahí se envía con su botón, que no es de tipo submit.
    if (!wide && step === 'review') {
      void launch()
    }
  }

  async function launch(): Promise<void> {
    if (submitting || team === null || rival === null || venue === null) {
      return
    }
    setGeneralError(null)
    // El usuario pudo quedarse en la revisión hasta que el inicio pasó: se revalida antes del POST.
    const schedule = scheduleCheck()
    if (schedule.focus !== null) {
      setFieldErrors(schedule.errors)
      goTo('slot', schedule.focus)
      return
    }
    setFieldErrors({})
    setSubmitting(true)
    // El vuelo empieza con el toque (SPEC §1 "Lanzar").
    setFlightDone(false)
    setFlying(true)
    const start = new Date(startIso)
    const text = messageToSend(message)
    const selection = callupReady ? selectionOf(roster, effectivePicks) : []
    try {
      const match = await createMatch(token, {
        sport: team.sport,
        venueId: venue.id,
        startAt: start.toISOString(),
        endAt: slotEnd(start, duration).toISOString(),
        proposerTeamId: team.id,
        rivalTeamId: rival.id,
        ...(text === undefined ? {} : { message: text }),
      })
      track({ name: 'propose_match', params: { sport: team.sport } })
      // SCRUM-237: la convocatoria se guarda con el partido recién creado. Si falla, el desafío ya
      // salió: se avisa en "Enviado" y se ofrece armarla en la página del partido.
      let callup: SentCallup = hasCallupStep ? 'later' : 'none'
      if (selection.length > 0) {
        try {
          await saveCallup(token, match.id, selection, team.id)
          callup = 'saved'
        } catch (error) {
          if (logoutOn401(error)) {
            return
          }
          callup = 'failed'
        }
      }
      setCreated({
        id: match.id,
        rivalName: rival.name,
        team: { name: team.name, logoUrl: team.logoUrl },
        rival: { name: rival.name, logoUrl: rival.logoUrl },
        callup,
        convened: selection.length,
      })
    } catch (error) {
      setFlying(false)
      setSubmitting(false)
      if (logoutOn401(error)) {
        return
      }
      if (error instanceof ApiError && error.isNetworkError) {
        setGeneralError({ text: OFFLINE_ERROR, retry: true })
        // SCRUM-157 (AC-2): el foco va a "Reintentar", no queda en <body>.
        setFocusRequest({ target: RETRY_BUTTON_ID })
        return
      }
      if (error instanceof ApiError && error.status === 400 && error.errors.length > 0) {
        applyServerErrors(error)
        return
      }
      // SCRUM-233: el mensaje al rival pasa por la moderación del muro; el borrador se conserva.
      if (
        error instanceof ApiError &&
        error.status === 422 &&
        error.errors.some((item) => item.code === OFFENSIVE_CODE)
      ) {
        setFieldErrors({ message: MESSAGE_OFFENSIVE_ERROR })
        goTo('review', MESSAGE_ID)
        return
      }
      // 409 horario tomado: vuelve al horario, recarga la ocupación y sugiere la siguiente hora libre.
      if (isConflictError(error)) {
        setConflict({ venueName: venue.name, takenIso: startIso })
        reloadOccupancy()
        goTo('slot')
        return
      }
      if (error instanceof ApiError && error.status === 403) {
        setGeneralError({ text: NOT_CAPTAIN_ERROR })
        setFocusRequest({ target: STEP_HEADING_ID })
        return
      }
      if (error instanceof ApiError && error.status === 404) {
        setGeneralError({ text: NOT_FOUND_ERROR })
        // "Elige de nuevo": se descarta lo que ya no existe y se vuelve a ese paso. SCRUM-129: por
        // mensaje exacto del backend; otro 404 deja las selecciones como están.
        if (error.message === VENUE_NOT_FOUND_MESSAGE) {
          setVenue(null)
          setPresetVenue(null)
          setForceVenueStep(true)
          goTo('venue')
        } else if (error.message === TEAM_NOT_FOUND_MESSAGE) {
          setRival(null)
          goTo('rival')
        } else {
          setFocusRequest({ target: STEP_HEADING_ID })
        }
        return
      }
      setGeneralError({ text: errorMessage(error, SUBMIT_FALLBACK_ERROR) })
      // SCRUM-157 (AC-1): tras el aviso, el foco pasa al título del paso (nuevo objeto en cada
      // error, así un segundo error seguido vuelve a mover el foco).
      setFocusRequest({ target: STEP_HEADING_ID })
    }
  }

  /** 400 con errors[]: cada campo vuelve a su paso con el copy de SPEC §2; otros → aviso general. */
  function applyServerErrors(error: ApiError): void {
    const mapped: FieldErrors = {}
    let target: { step: Step; focus: string } | null = null
    const general: string[] = []
    const schedule = validateSlot(dayKey, startIso, duration, blocks, new Date(), bounds)
    // SCRUM-115: si el BE rechaza por horizonte y el cliente no lo detectó (reloj desfasado),
    // se muestra el mensaje de horizonte.
    const serverStartHorizon = error.errors.some(
      (item) => item.field === 'startAt' && item.message === BACKEND_START_HORIZON_MESSAGE,
    )
    // SCRUM-165: la ventana de 08:00 a 23:00 (SCRUM-166) se muestra con su texto exacto.
    const serverStartWindow = error.errors.some(
      (item) => item.field === 'startAt' && item.message === BACKEND_START_WINDOW_MESSAGE,
    )
    const message = (item: { field: string; message: string }): string => {
      const technical = TECHNICAL_SCHEDULE_MESSAGE.test(item.message)
      if (item.field === 'rivalTeamId') return OWN_TEAM_ERROR
      if (item.field === 'sport') return SPORT_ERROR
      if (item.field === 'startAt') {
        return (
          schedule.startAt ??
          (serverStartHorizon
            ? START_HORIZON_ERROR
            : serverStartWindow
              ? BACKEND_START_WINDOW_MESSAGE
              : technical
                ? DATE_GONE_ERROR
                : BLOCK_ERROR)
        )
      }
      if (item.field === 'endAt') return technical ? END_BEFORE_START_ERROR : BLOCK_ERROR
      if (item.field === 'message') return MESSAGE_LENGTH_ERROR
      return item.message
    }
    for (const item of error.errors) {
      const location = FIELD_STEPS[item.field]
      if (!location) {
        general.push(item.message)
        continue
      }
      if (location.key === null) {
        general.push(item.message)
      } else if (mapped[location.key] === undefined) {
        mapped[location.key] = message(item)
      }
      if (target === null || STEP_ORDER.indexOf(location.step) < STEP_ORDER.indexOf(target.step)) {
        target = location
      }
    }
    setFieldErrors(mapped)
    if (general.length > 0 || target === null) {
      setGeneralError({ text: general.length > 0 ? general.join(' ') : errorMessage(error) })
    }
    if (target !== null) {
      if (target.step === 'venue') setForceVenueStep(true)
      goTo(target.step, target.focus)
    } else {
      // SCRUM-157 (AC-1): 400 solo con error general → el foco pasa al título del paso.
      setFocusRequest({ target: STEP_HEADING_ID })
    }
  }

  function applySuggestion(slot: DaySlot): void {
    onStartChange(slot.start.toISOString())
    // "Usar 21:30" abre también el bloque de esa hora.
    setBlockChoice(slot.group)
  }

  function preloadRetireModal(): void {
    void LazyConfirmModal.preload()
  }

  function openRetire(): void {
    // SCRUM-208: si el chunk del modal falló antes, este clic es el reintento.
    LazyConfirmModal.retry()
    setRetireError(null)
    setRetire('confirm')
  }

  function onRetireModalError(): void {
    // El desafío ya se lanzó: la pantalla "enviado" sigue, se avisa y no se llama a cancelMatch.
    setRetire('idle')
    setRetireError(RETIRE_MODAL_CHUNK_ERROR)
  }

  async function confirmRetire(): Promise<void> {
    if (created === null) {
      return
    }
    setRetire('busy')
    setRetireError(null)
    try {
      await cancelMatch(token, created.id)
      setRetire('done')
      setFocusRequest({ target: SENT_HEADING_ID })
    } catch (error) {
      if (logoutOn401(error)) {
        return
      }
      // 409: el desafío ya cambió (aceptado, rechazado): no se ofrece retirar de nuevo.
      const conflicted = isConflictError(error)
      setRetire(conflicted ? 'blocked' : 'idle')
      setRetireError(conflicted ? RETIRE_CONFLICT_ERROR : errorMessage(error, RETIRE_FALLBACK_ERROR))
    }
  }

  const backLink = (
    <Link to={ROUTES.matches} className="pzc-back">
      <span aria-hidden="true">←</span> Mis desafíos
    </Link>
  )

  if (sentVisible) {
    const retired = retire === 'done'
    return (
      <main className="pz-app pzc pzl" data-mode={mode}>
        {/* SCRUM-239/214: la secuencia de entrada corre una vez y solo con movimiento completo; con
            "reducir movimiento", poco alto o equipo lento queda quieta, con los mismos datos. */}
        <section
          className="pzc-detail pzc-detail--narrow pzg-sent"
          data-motion={mode === '3d' && !retired ? 'full' : 'static'}
          aria-labelledby={SENT_HEADING_ID}
        >
          {backLink}
          {retired ? null : <EnviadoEscena team={created.team} rival={created.rival} />}
          <p className="pzc-eyebrow pzc-detail__eyebrow">El desafío</p>
          <h1 id={SENT_HEADING_ID} ref={sentHeadingRef} tabIndex={-1} className="pzl-title pzg-sent__rise">
            {retired ? RETIRED_TEXT : sentTitle(created.rivalName)}
          </h1>
          {retired ? null : <p className="pzc-muted pzc-detail__lead pzg-sent__rise">{SENT_NOTE}</p>}
          {retired ? null : <EnviadoEstado rivalName={created.rivalName} />}
          {/* SCRUM-237: qué pasó con la convocatoria (nada si el flujo no tuvo ese paso). */}
          {!retired && created.callup === 'saved' ? (
            <p className="pzg-sent__callup pzg-sent__after">{callupSavedText(created.convened, created.rivalName)}</p>
          ) : null}
          {!retired && created.callup === 'failed' ? (
            <div role="alert" className="pzl-alert pzg-sent__callup pzg-sent__after">
              <p className="pzl-alert__text">{CALLUP_FAILED_TEXT}</p>
              <Link to={matchCallupPath(created.id)} className="pzg-sent__link">
                {CALLUP_LINK_LABEL}
              </Link>
            </div>
          ) : null}
          {!retired && created.callup === 'later' ? (
            <p className="pzg-sent__callup pzg-sent__after">
              <Link to={matchCallupPath(created.id)} className="pzg-sent__link">
                {CALLUP_LINK_LABEL}
              </Link>
            </p>
          ) : null}
          {retired ? null : (
            <p className="pzg-sent__muro pzg-sent__after">
              <Link to={ROUTES.muro} className="pzg-sent__link">
                {MURO_LINK_LABEL}
              </Link>
            </p>
          )}
          {retireError ? (
            <div role="alert" className="pzl-alert pzc-detail__lead">
              <p className="pzl-alert__text">{retireError}</p>
            </div>
          ) : null}
        </section>
        <div className="pzc-dock">
          <div className="pzc-dock__inner pzc-dock__inner--narrow">
            {/* Montado mientras el modal está abierto: al cerrarlo (Escape, Cancelar) el foco vuelve aquí. */}
            {retire === 'idle' || retire === 'confirm' || retire === 'busy' ? (
              <button
                type="button"
                className="pzc-secondary"
                onClick={openRetire}
                // SCRUM-208: en red lenta el chunk del modal ya viene bajando (al ver la pantalla, al
                // acercar el puntero o el foco), así el clic responde al tiro.
                onPointerEnter={preloadRetireModal}
                onFocus={preloadRetireModal}
                disabled={retire === 'busy'}
              >
                Retirar desafío
              </button>
            ) : null}
            <Link to={SENT_PATH} className="pzc-cta pzc-dock__primary">
              Ver mis desafíos
            </Link>
          </div>
        </div>
        {retire === 'confirm' || retire === 'busy' ? (
          // SCRUM-190: modal diferido (Base UI); mientras baja no se pinta nada, el foco sigue en el botón.
          <PieceBoundary
            piece={LazyConfirmModal}
            fallback={null}
            errorText={RETIRE_MODAL_CHUNK_ERROR}
            onError={onRetireModalError}
          >
            <LazyConfirmModal
              title="¿Retirar este desafío?"
              message="No se puede deshacer."
              confirmLabel="Retirar desafío"
              danger
              busy={retire === 'busy'}
              onConfirm={() => void confirmRetire()}
              onCancel={() => setRetire('idle')}
              returnFocusFallbackRef={sentHeadingRef}
            />
          </PieceBoundary>
        ) : null}
      </main>
    )
  }

  if (teamsState.status !== 'ready' || team === null) {
    return (
      <main className="pz-app pzc pzl" data-mode={mode}>
        {/* SCRUM-240: en escritorio, mientras carga, la sección ya tiene el ancho de la página única
            (si no, al llegar los equipos todo se corre hacia el costado). */}
        <section
          className={wide && teamsState.status === 'loading' ? 'pzc-detail' : 'pzc-detail pzc-detail--narrow'}
        >
          {backLink}
          {teamsState.status === 'loading' ? (
            <>
              <div className="pzl-cartel" data-loading="" aria-hidden="true" />
              <p role="status" className="pzc-sr">
                Cargando tus equipos
              </p>
            </>
          ) : null}
          {teamsState.status === 'error' ? (
            <div role="alert" className="pzl-alert">
              <p className="pzl-alert__text">{teamsState.message}</p>
              <button
                type="button"
                className="pzl-alert__action"
                onClick={() => {
                  setTeamsState({ status: 'loading' })
                  setTeamsRetry((value) => value + 1)
                }}
              >
                Reintentar
              </button>
            </div>
          ) : null}
          {teamsState.status === 'ready' && rematchFrom !== null ? (
            <div className="pzc-box">
              <h1 className="pzl-title">No puedes pedir esta revancha</h1>
              <p>{rematchNotCaptainText(rematchFrom.teamName)}</p>
              <Link to={ROUTES.matches} className="pzc-cta">
                Ver mis desafíos
              </Link>
            </div>
          ) : null}
          {teamsState.status === 'ready' && rematchFrom === null ? (
            <div className="pzc-box">
              <p className="pzl-title">{NOT_CAPTAIN_MESSAGE}</p>
              <Link to={ROUTES.teamsNew} className="pzc-cta">
                Crear equipo
              </Link>
            </div>
          ) : null}
        </section>
      </main>
    )
  }

  // Errores del horario: los del envío/BE pisan al conflicto derivado del inicio elegido; con el
  // aviso del 409 a la vista no se repite.
  const startConflict = startIso !== '' && conflict === null ? slotErrors.startAt : undefined
  const startError = fieldErrors.startAt ?? startConflict
  const suggestion =
    conflict === null || occupancy.status === 'loading'
      ? undefined
      : nextFreeSlot(dayKey, conflict.takenIso, duration, blocks, now)

  // Página única: la cancha espera a los rivales, la disponibilidad y el plantel; lo demás, además,
  // a las canchas (si esa sección existe). Así cada sección se agrega al final, sin mover las de arriba.
  const upperSettled = rivalsSettled && availabilityState.settled && rosterState.settled
  const lowerSettled = upperSettled && (venuesSettled || !steps.includes('venue'))
  /** El paso se pinta: el actual en el flujo por pasos; en la página única, todos los que ya pueden. */
  const show = (target: Step): boolean => {
    if (!wide) return step === target
    if (target === 'rival') return true
    if (target === 'venue') return steps.includes('venue') && upperSettled
    return lowerSettled && (target === 'review' || steps.includes(target))
  }
  const cartel = (
    <CartelEnVivo
      team={team}
      rival={rival}
      venueName={venueName}
      startIso={selectedStart || null}
      duration={duration}
      flying={flying}
    />
  )
  // SCRUM-238 · Plan del partido: solo las filas con dato.
  const planBlock = (
    <>
      <h2 className="pzg-plan__title">{PLAN_TITLE}</h2>
      <dl className="pzl-review">
        {hasCallupStep ? (
          <div>
            <dt>Convocatoria</dt>
            <dd>
              {callupReady
                ? planCallupText(callupCounts)
                : wide && callupChoice !== 'later'
                  ? PLAN_EMPTY_TEXT
                  : PLAN_LATER_TEXT}
            </dd>
          </div>
        ) : null}
        <div>
          <dt>Reserva</dt>
          <dd>{PLAN_BOOKING_TEXT}</dd>
        </div>
        {planCost !== null ? (
          <div>
            <dt>Cuota</dt>
            <dd>{planCost}</dd>
          </div>
        ) : null}
        {callupReady ? (
          <div>
            <dt>Aviso al equipo</dt>
            <dd>{planNoticeText(callupCounts.convened)}</dd>
          </div>
        ) : null}
      </dl>
    </>
  )
  const messageBlock = (
    <div className="pzg-message">
      <label htmlFor={MESSAGE_ID} className="pzc-label">
        {MESSAGE_LABEL}
      </label>
      <textarea
        id={MESSAGE_ID}
        className="pzl-input pzg-message__input"
        value={message}
        maxLength={MESSAGE_MAX}
        rows={3}
        onChange={(event) => {
          setMessage(event.target.value)
          clearError('message')
        }}
        aria-invalid={fieldErrors.message ? true : undefined}
        aria-describedby={fieldErrors.message ? `${MESSAGE_ERROR_ID} ${MESSAGE_COUNT_ID}` : MESSAGE_COUNT_ID}
        disabled={submitting}
      />
      {fieldErrors.message ? (
        <p id={MESSAGE_ERROR_ID} role="alert" className="pzl-error">
          {fieldErrors.message}
        </p>
      ) : null}
      <p id={MESSAGE_COUNT_ID} className="pzg-message__count">
        {messageLength(message)} de {MESSAGE_MAX}
      </p>
    </div>
  )

  return (
    <main className="pz-app pzc pzl" data-mode={mode}>
      <section className="pzc-detail">
        {backLink}
        <div className={wide ? 'pzl-layout pzg-desk' : 'pzl-layout'}>
          {compactCartel ? (
            <CartelMini
              team={team}
              rival={rival}
              venueName={venueName}
              dayKey={dayKey}
              startIso={selectedStart || null}
              duration={duration}
            />
          ) : null}
          {/* En el horario, la convocatoria y la revisión, bajo 1024 px el cartel grande cede su lugar
              al compacto (cuando.css). El contenedor es `display: contents` fuera de ese caso: el
              cartel sigue siendo fijo y no se remonta. En escritorio el grande sigue ahí y vuela al enviar. */}
          {/* En la página única (SCRUM-240) el cartel va en la columna del plan, a la derecha. */}
          {wide ? null : (
            <div className={compactCartel ? 'pzl-cartel-box pzl-cartel-desk' : 'pzl-cartel-box'}>{cartel}</div>
          )}
          <form
            onSubmit={handleSubmit}
            noValidate
            className={wide ? 'pzl-panel pzg-desk__steps' : step === 'slot' ? 'pzl-panel pzl-step' : 'pzl-panel'}
          >
            {wide ? (
              <div>
                <p className="pzc-eyebrow">El desafío</p>
                <h1 id={STEP_HEADING_ID} tabIndex={-1} className="pzl-title">
                  {DESK_TITLE}
                </h1>
                <p className="pzg-context">{crew ? crewContext(team.name, crew, dayKey) : null}</p>
              </div>
            ) : (
              <div>
                <p className="pzc-eyebrow" aria-live="polite">
                  {step === 'review' ? 'Revisión' : `Paso ${stepIndex + 1} de ${steps.length}`}
                </p>
                {/* SCRUM-235: barra de progreso del flujo, un tramo por paso (completa en la revisión). */}
                <div className="pzg-progress" aria-hidden="true">
                  {steps.map((item, index) => (
                    <span
                      key={item}
                      className="pzg-progress__step"
                      data-done={step === 'review' || index <= stepIndex ? '' : undefined}
                    />
                  ))}
                </div>
                <h1 id={STEP_HEADING_ID} tabIndex={-1} className="pzl-title">
                  {step === 'callup' ? callupTitle(dayKey) : STEP_TITLES[step]}
                </h1>
                {/* Línea reservada: el contexto llega con la disponibilidad y no empuja el paso. */}
                {step === 'rival' || step === 'venue' ? (
                  <p className="pzg-context">{crew ? crewContext(team.name, crew, dayKey) : null}</p>
                ) : null}
              </div>
            )}

            {generalError ? (
              <div role="alert" className="pzl-alert">
                <p className="pzl-alert__text">{generalError.text}</p>
                {generalError.retry ? (
                  <button id={RETRY_BUTTON_ID} type="button" className="pzl-alert__action" onClick={() => void launch()}>
                    Reintentar
                  </button>
                ) : null}
              </div>
            ) : null}

            {show('rival') ? (
              <StepSection wide={wide} id={sectionHeadingId('rival')} title={STEP_TITLES.rival}>
                {teams.length > 1 ? (
                  <div className="pzl-field">
                    <label htmlFor="challenge-team" className="pzc-label">
                      Desafías con
                    </label>
                    <select
                      id="challenge-team"
                      className="pzl-input"
                      value={team.id}
                      onChange={(event) => selectTeam(event.target.value)}
                    >
                      {teams.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} · {SPORT_LABELS[item.sport]}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
                {comunasOpen ? (
                  <section aria-labelledby="team-comunas-title" className="pzl-panel">
                    <h2 id="team-comunas-title" className="pzc-h2">
                      Comunas de {team.name}
                    </h2>
                    {/* SCRUM-190: selector diferido (Base UI); baja al abrir el panel. */}
                    {/* SCRUM-208: si el chunk falla, error local con "Reintentar"; el formulario sigue. */}
                    <PieceBoundary
                      piece={LazyComunaPicker}
                      fallback={<LoadingSkeleton label="Cargando comunas" layout="compact" />}
                      errorText={COMUNAS_CHUNK_ERROR}
                    >
                      <LazyComunaPicker
                        id={COMUNAS_INPUT_ID}
                        label="Comunas del equipo"
                        value={comunaDraft}
                        onChange={(ids) => {
                          setComunaDraft(ids)
                          clearError('comunaIds')
                        }}
                        error={fieldErrors.comunaIds}
                        hint="Elige entre 1 y 5 comunas"
                        disabled={savingComunas}
                        variant="pizarra"
                      />
                    </PieceBoundary>
                    {/* QA D2: el preventDefault del mousedown deja el foco en el combobox hasta el clic.
                        Desde SCRUM-136 la lista flota (no empuja el botón), pero se conserva. */}
                    <button
                      type="button"
                      className="pzc-secondary"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => void saveComunas()}
                      disabled={savingComunas}
                    >
                      {savingComunas ? 'Guardando…' : 'Guardar comunas del equipo'}
                    </button>
                  </section>
                ) : null}
                <RivalPicker
                  key={`${team.id}|${comunasVersion}`}
                  accessToken={token}
                  teamId={team.id}
                  sportLabel={sportLabel}
                  selected={rival}
                  onSelect={(selected) => {
                    autoTeam.current.touched = true
                    setRival(selected)
                    clearError('rivalTeamId')
                  }}
                  onAddComunas={openComunas}
                  onSettled={markRivalsSettled}
                  error={fieldErrors.rivalTeamId}
                  disabled={submitting}
                  ficha={
                    rival ? (
                      <RivalFicha
                        rival={rival}
                        headToHead={headToHead}
                        pending={pendingFrom(receivedChallenges, rival.id)}
                      />
                    ) : null
                  }
                />
              </StepSection>
            ) : null}

            {show('venue') ? (
              <StepSection wide={wide} id={sectionHeadingId('venue')} title={STEP_TITLES.venue}>
                <MatchVenuePicker
                  accessToken={token}
                  teamId={team.id}
                  sport={team.sport}
                  sportLabel={sportLabel}
                  selected={venue}
                  onSelect={(selected) => {
                    setVenue(selected)
                    clearError('venueId')
                  }}
                  error={fieldErrors.venueId}
                  disabled={submitting}
                  costOf={costOf}
                  onSettled={markVenuesSettled}
                />
              </StepSection>
            ) : null}

            {show('slot') ? (
              <StepSection wide={wide} id={sectionHeadingId('slot')} title={STEP_TITLES.slot}>
                {conflict ? (
                  <div role="alert" className="pzl-alert">
                    <p className="pzl-alert__text">{takenText(conflict.venueName, suggestion)}</p>
                    {suggestion ? (
                      <button type="button" className="pzl-alert__action" onClick={() => applySuggestion(suggestion)}>
                        Usar {suggestion.label}
                      </button>
                    ) : null}
                  </div>
                ) : null}
                <MatchSlotPicker
                  dayKey={dayKey}
                  minDay={bounds.min}
                  maxDay={bounds.max}
                  onDayChange={onDayChange}
                  duration={duration}
                  onDurationChange={onDurationChange}
                  selectedStart={selectedStart}
                  onStartChange={onStartChange}
                  block={blockChoice}
                  onBlockChange={setBlockChoice}
                  hasVenue={venue !== null}
                  occupancy={occupancy}
                  onRetryOccupancy={reloadOccupancy}
                  errors={{ day: fieldErrors.day, startAt: startError, endAt: fieldErrors.endAt }}
                  disabled={submitting}
                  now={now}
                  crew={crew}
                />
              </StepSection>
            ) : null}

            {show('callup') ? (
              <StepSection wide={wide} id={sectionHeadingId('callup')} title={callupTitle(dayKey)}>
                {wide && callupChoice === 'later' ? (
                  // Página única: "Convocar después" pliega la sección y se puede retomar ahí mismo.
                  <div className="pzg-squad">
                    <p className="pzg-squad__note">{PLAN_LATER_TEXT}.</p>
                    <button
                      type="button"
                      className="pzl-link pzg-squad__later"
                      onClick={() => setCallupChoice('unseen')}
                      disabled={submitting}
                    >
                      {CALLUP_NOW_LABEL}
                    </button>
                  </div>
                ) : (
                  <ConvocarPaso
                    roster={roster}
                    picks={effectivePicks}
                    onToggle={(userId) => setPicks(cyclePick(roster, effectivePicks, userId))}
                    needed={needed}
                    hasAvailability={available !== null}
                    // Sin hora elegida todavía no se sabe quién puede: se dice eso, no que nadie marcó.
                    hint={crew !== null && selectedStart === '' ? CALLUP_PICK_HOUR_TEXT : undefined}
                    missing={missingLine(roster, available, dayKey)}
                    onLater={wide ? () => setCallupChoice('later') : skipCallup}
                    disabled={submitting}
                  />
                )}
              </StepSection>
            ) : null}

            {!wide && step === 'review' && rival !== null && venue !== null ? (
              <>
                <p className="pzc-muted">{REVIEW_NOTE}</p>
                <dl className="pzl-review">
                  <div>
                    <dt>Desafías con</dt>
                    <dd>{team.name}</dd>
                  </div>
                  <div>
                    <dt>Rival</dt>
                    <dd>{rival.name}</dd>
                  </div>
                  <div>
                    <dt>Cancha</dt>
                    <dd>
                      {venue.name} · {venue.comuna ? `${venue.comuna.nombre}, ${venue.city}` : venue.city}
                    </dd>
                  </div>
                  <div>
                    <dt>Horario</dt>
                    <dd>{formatSantiagoRange(new Date(startIso), slotEnd(new Date(startIso), duration))}</dd>
                  </div>
                </dl>
                {planBlock}
                {messageBlock}
                <p className="pzg-plan__note">{PLAN_NOTE}</p>
              </>
            ) : null}

            {show('review') && wide ? (
              <StepSection wide id={sectionHeadingId('review')} title={DESK_MESSAGE_TITLE}>
                {messageBlock}
              </StepSection>
            ) : null}

            {wide ? null : (
              <div className="pzc-dock">
                <div className="pzc-dock__inner">
                  {stepIndex > 0 || step === 'review' ? (
                    <button key="back" type="button" className="pzc-secondary" onClick={goBack} disabled={submitting}>
                      Atrás
                    </button>
                  ) : null}
                  {/* keys distintas: React no debe reusar el nodo y cambiarle type button→submit
                      dentro del mismo clic (eso dispararía el envío al llegar a la revisión). */}
                  {step !== 'review' ? (
                    <button
                      key="next"
                      type="button"
                      onClick={goNext}
                      disabled={submitting || savingComunas}
                      className="pzc-cta pzc-dock__primary"
                    >
                      {step === 'callup'
                        ? CALLUP_NEXT_LABEL
                        : step === 'rival' && rival !== null
                          ? `Seguir con ${rival.name}`
                          : 'Siguiente'}
                    </button>
                  ) : (
                    <button key="launch" type="submit" disabled={submitting} className="pzc-cta pzc-dock__primary">
                      {submitting ? SENDING_LABEL : SEND_LABEL}
                    </button>
                  )}
                </div>
              </div>
            )}
          </form>
          {wide ? (
            // SCRUM-240 · Columna fija: el cartel, el plan del partido y el único botón azul.
            <aside className="pzg-desk__aside" aria-label={PLAN_TITLE}>
              <div className="pzl-cartel-box">{cartel}</div>
              {planBlock}
              <p className="pzg-plan__note">{PLAN_NOTE}</p>
              <button type="button" className="pzc-cta pzg-desk__send" onClick={sendWide} disabled={submitting || savingComunas}>
                {submitting ? SENDING_LABEL : SEND_LABEL}
              </button>
            </aside>
          ) : null}
        </div>
      </section>
    </main>
  )
}
