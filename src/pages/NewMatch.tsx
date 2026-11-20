import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/desafios/bandeja.css'
import '../features/desafios/lanzar.css'
import '../features/desafios/cuando.css'
import '../features/gestion/gestion.css'
import { track } from '../analytics/events'
import { Suspense, useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { Spinner } from '../components/Spinner'
import { MATCH_DAY_ID, MATCH_DURATION_ID, MATCH_START_ID, MatchSlotPicker } from '../components/MatchSlotPicker'
import { MatchVenuePicker } from '../components/MatchVenuePicker'
import { RivalPicker } from '../components/RivalPicker'
import { NEW_MATCH_DAY_PARAM, NEW_MATCH_SLOT_PARAM, ROUTES } from '../constants/routes'
import { SPORT_LABELS } from '../constants/teams'
import { useAuth } from '../context/auth-context'
import { formatCLP, toVenuePrice } from '../features/canchas/precio'
import { useMotionMode } from '../features/canchas/useMotionMode'
import { RivalFicha } from '../features/gestion/RivalFicha'
import { crewAt, crewContext, dayCrew, pendingFrom, toCrew, venueCost, weekdayName } from '../features/gestion/gestion'
import { useHeadToHead, useReceivedChallenges, useTeamAvailability } from '../features/gestion/useGestion'
import { bestDay, playersNeeded, weekAhead } from '../features/panel/panel'
import { CartelEnVivo } from '../features/desafios/CartelEnVivo'
import { CartelMini } from '../features/desafios/CartelMini'
import { DAY_DEBOUNCE_MS } from '../features/desafios/cuando'
import { LazyComunaPicker, LazyConfirmModal } from '../features/desafios/lazyPieces'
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
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { useVenueOccupancy } from '../hooks/useVenueOccupancy'
import { ApiError } from '../services/api'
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

type Step = 'rival' | 'venue' | 'slot' | 'review'
const STEP_ORDER: readonly Step[] = ['rival', 'venue', 'slot', 'review']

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
const RETIRE_CONFLICT_ERROR = 'Este desafío ya cambió de estado. Revísalo en tus desafíos.'
/** Duración del vuelo del cartel (SPEC §3). */
export const FLIGHT_MS = 560

const STEP_HEADING_ID = 'new-match-step-heading'
const SENT_HEADING_ID = 'new-match-sent-heading'
/** SCRUM-157: "Reintentar" del aviso general (sin red); recibe el foco tras el error. */
const RETRY_BUTTON_ID = 'new-match-retry'
const COMUNAS_INPUT_ID = 'team-comunas'
const SENT_PATH = `${ROUTES.matches}?tab=enviados`

type FieldKey = 'comunaIds' | 'rivalTeamId' | 'venueId' | 'day' | 'startAt' | 'endAt'
type FieldErrors = Partial<Record<FieldKey, string>>

/** Campo del BE (400 errors[]) → paso, elemento a enfocar y campo donde se muestra. */
const FIELD_STEPS: Record<string, { step: Step; focus: string; key: FieldKey | null }> = {
  proposerTeamId: { step: 'rival', focus: STEP_HEADING_ID, key: null },
  rivalTeamId: { step: 'rival', focus: STEP_HEADING_ID, key: 'rivalTeamId' },
  venueId: { step: 'venue', focus: STEP_HEADING_ID, key: 'venueId' },
  sport: { step: 'venue', focus: STEP_HEADING_ID, key: 'venueId' },
  startAt: { step: 'slot', focus: MATCH_START_ID, key: 'startAt' },
  endAt: { step: 'slot', focus: MATCH_DURATION_ID, key: 'endAt' },
}

/** Mensajes técnicos del BE para fechas ("startAt debe ser una fecha ISO 8601…"): no se muestran. */
const TECHNICAL_SCHEDULE_MESSAGE = /startAt|endAt|ISO 8601/

type TeamsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; teams: TeamSummary[] }

/**
 * /partidos/nuevo — El Desafío, dirección A "Pizarra" (SCRUM-80, SPEC SCRUM-78): un paso por
 * decisión (rival → cancha → horario) con el cartel que se arma en vivo, revisión y envío
 * ("el cartel sale disparado"). Con `?venueId=` (SCRUM-118) se salta la cancha.
 */
export function NewMatch() {
  const { accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const mode = useMotionMode()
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
  const [step, setStep] = useState<Step>('rival')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [generalError, setGeneralError] = useState<{ text: string; retry?: boolean } | null>(null)
  /** 409 al lanzar: la hora tomada y la cancha, para sugerir la siguiente libre. */
  const [conflict, setConflict] = useState<{ venueName: string; takenIso: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [flying, setFlying] = useState(false)
  const [flightDone, setFlightDone] = useState(false)
  const [created, setCreated] = useState<{ id: string; rivalName: string } | null>(null)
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
    }
  }, [sentVisible])

  const teams = teamsState.status === 'ready' ? teamsState.teams : []
  const team = teams.find((item) => item.id === teamId) ?? null
  // La cancha preseleccionada vale solo si es del deporte del equipo y no está archivada.
  const presetFits =
    presetVenue !== null && team !== null && !presetVenue.archived && presetVenue.sports.includes(team.sport)
  const venue = venueChoice ?? (presetFits ? presetVenue : null)
  const steps = STEP_ORDER.filter(
    (item) => item !== 'review' && (item !== 'venue' || !presetFits || venueChoice !== null || forceVenueStep),
  )

  // SCRUM-165: recorrer la tira de días con las flechas no dispara una petición por día.
  const occupancyDay = useDebouncedValue(dayKey, DAY_DEBOUNCE_MS)
  const { state: loadedOccupancy, reload: reloadOccupancy } = useVenueOccupancy(
    accessToken,
    (step === 'slot' || step === 'review') && venue !== null ? venue.id : null,
    occupancyDay,
  )
  const occupancy = occupancyDay === dayKey ? loadedOccupancy : ({ status: 'loading' } as const)

  // Épica SCRUM-213 · datos de gestión. Cada uno es `null`/vacío mientras carga o si falla, y el
  // paso que lo usa se pinta entonces como la vista normal (SCRUM-212).
  const teamAvailability = useTeamAvailability(accessToken, team?.id ?? null)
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
  const sportLabel = team ? SPORT_LABELS[team.sport] : ''
  const venueName = venue?.name ?? null
  const stepIndex = steps.indexOf(step)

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
    setFocusRequest({ target: focus })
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

  /** Errores del paso actual (validación del cliente). */
  function stepErrors(): { errors: FieldErrors; focus: string | null } {
    if (step === 'rival' && rival === null) {
      return { errors: { rivalTeamId: RIVAL_REQUIRED_ERROR }, focus: STEP_HEADING_ID }
    }
    if (step === 'venue' && venue === null) {
      return { errors: { venueId: VENUE_REQUIRED_ERROR }, focus: STEP_HEADING_ID }
    }
    if (step === 'slot') {
      return scheduleCheck()
    }
    return { errors: {}, focus: null }
  }

  function goNext(): void {
    const { errors, focus } = stepErrors()
    setGeneralError(null)
    if (focus !== null) {
      setFieldErrors(errors)
      setFocusRequest({ target: focus })
      return
    }
    setFieldErrors({})
    goTo(step === 'slot' ? 'review' : steps[stepIndex + 1])
  }

  function goBack(): void {
    setFieldErrors({})
    setGeneralError(null)
    setConflict(null)
    goTo(step === 'review' ? 'slot' : steps[stepIndex - 1])
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    // Enter en un input dispara el submit implícito del form: solo la revisión lanza.
    if (step === 'review') {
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
    try {
      const match = await createMatch(token, {
        sport: team.sport,
        venueId: venue.id,
        startAt: start.toISOString(),
        endAt: slotEnd(start, duration).toISOString(),
        proposerTeamId: team.id,
        rivalTeamId: rival.id,
      })
      track({ name: 'propose_match', params: { sport: team.sport } })
      setCreated({ id: match.id, rivalName: rival.name })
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
        <section className="pzc-detail pzc-detail--narrow" aria-labelledby={SENT_HEADING_ID}>
          {backLink}
          <p className="pzc-eyebrow pzc-detail__eyebrow">El desafío</p>
          <h1 id={SENT_HEADING_ID} ref={sentHeadingRef} tabIndex={-1} className="pzl-title">
            {retired ? RETIRED_TEXT : sentTitle(created.rivalName)}
          </h1>
          {retired ? null : <p className="pzc-muted pzc-detail__lead">{SENT_NOTE}</p>}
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
                onClick={() => setRetire('confirm')}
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
          <Suspense fallback={null}>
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
          </Suspense>
        ) : null}
      </main>
    )
  }

  if (teamsState.status !== 'ready' || team === null) {
    return (
      <main className="pz-app pzc pzl" data-mode={mode}>
        <section className="pzc-detail pzc-detail--narrow">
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

  return (
    <main className="pz-app pzc pzl" data-mode={mode}>
      <section className="pzc-detail">
        {backLink}
        <div className="pzl-layout">
          {step === 'slot' ? (
            <CartelMini
              team={team}
              rival={rival}
              venueName={venueName}
              dayKey={dayKey}
              startIso={selectedStart || null}
              duration={duration}
            />
          ) : null}
          {/* En el paso de horario, bajo 1024 px el cartel grande cede su lugar al compacto (cuando.css).
              El contenedor es `display: contents` fuera de ese caso: el cartel sigue siendo fijo y no se remonta. */}
          <div className={step === 'slot' ? 'pzl-cartel-box pzl-cartel-desk' : 'pzl-cartel-box'}>
            <CartelEnVivo
              team={team}
              rival={rival}
              venueName={venueName}
              startIso={selectedStart || null}
              duration={duration}
              flying={flying}
            />
          </div>
          <form onSubmit={handleSubmit} noValidate className={step === 'slot' ? 'pzl-panel pzl-step' : 'pzl-panel'}>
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
                {STEP_TITLES[step]}
              </h1>
              {/* Línea reservada: el contexto llega con la disponibilidad y no empuja el paso. */}
              {step === 'rival' || step === 'venue' ? (
                <p className="pzg-context">{crew ? crewContext(team.name, crew, dayKey) : null}</p>
              ) : null}
            </div>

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

            {step === 'rival' ? (
              <>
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
                    <Suspense fallback={<Spinner label="Cargando comunas" tone="pizarra" />}>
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
                    </Suspense>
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
              </>
            ) : null}

            {step === 'venue' ? (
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
              />
            ) : null}

            {step === 'slot' ? (
              <>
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
              </>
            ) : null}

            {step === 'review' && rival !== null && venue !== null ? (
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
              </>
            ) : null}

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
                    {step === 'rival' && rival !== null ? `Seguir con ${rival.name}` : 'Siguiente'}
                  </button>
                ) : (
                  <button key="launch" type="submit" disabled={submitting} className="pzc-cta pzc-dock__primary">
                    {submitting ? 'Lanzando…' : 'Lanzar desafío'}
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </section>
    </main>
  )
}
