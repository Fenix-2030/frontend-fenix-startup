import { track } from '../analytics/events'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ComunaChips } from '../components/ComunaChips'
import { ComunaPicker } from '../components/ComunaPicker'
import { MATCH_DAY_ID, MATCH_DURATION_ID, MATCH_START_ID, MatchSlotPicker } from '../components/MatchSlotPicker'
import { MatchVenuePicker } from '../components/MatchVenuePicker'
import { RivalPicker } from '../components/RivalPicker'
import { Spinner } from '../components/Spinner'
import { Stepper } from '../components/Stepper'
import { TeamAvatar } from '../components/TeamAvatar'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { CourtHeader, Page } from '../components/ui/CourtHeader'
import { FieldError } from '../components/ui/Field'
import { MatchupSplit } from '../components/ui/MatchupSplit'
import {
  CARD_CLASS,
  LABEL_CLASS,
  RADIO_CARD_CLASS,
  RADIO_INPUT_CLASS,
  buttonClass,
} from '../components/ui/styles'
import { MATCH_SIDE_LABELS } from '../constants/matches'
import { ROUTES, matchDetailPath } from '../constants/routes'
import { SPORT_LABELS } from '../constants/teams'
import { useAuth } from '../context/auth-context'
import { useToast } from '../context/toast-context'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { useVenueOccupancy } from '../hooks/useVenueOccupancy'
import { ApiError } from '../services/api'
import { COMUNAS_COUNT_ERROR, COMUNAS_MAX } from '../services/comunas'
import { createMatch } from '../services/matches'
import { listTeams, updateTeam } from '../services/teams'
import type { RivalTeam, TeamSummary } from '../services/teams'
import { getVenue } from '../services/venues'
import type { VenueDetail, VenueSummary } from '../services/venues'
import { errorMessage } from '../utils/errors'
import { isConflictError } from '../utils/matchCancellation'
import {
  BACKEND_START_HORIZON_MESSAGE,
  END_BEFORE_START_ERROR,
  MATCH_DEFAULT_DURATION_MINUTES,
  MATCH_MAX_START_DAYS,
  START_HORIZON_ERROR,
  START_PAST_ERROR,
} from '../utils/matchSchedule'
import {
  SLOT_BUSY_ERROR,
  dayBounds,
  formatSantiagoRange,
  slotAvailability,
  slotEnd,
} from '../utils/matchSlots'
import type { OccupancyBlock } from '../utils/matchSlots'

const NEW_MATCH_STEPS = ['Equipo', 'Rival', 'Cancha y horario', 'Confirmar'] as const
const TEAM_STEP = 0
const RIVAL_STEP = 1
const VENUE_STEP = 2
const CONFIRM_STEP = 3

export const NOT_CAPTAIN_MESSAGE = 'Necesitas ser capitán de un equipo para proponer partidos'
export const TEAM_REQUIRED_ERROR = 'Elige el equipo que propone el partido'
export const COMUNAS_REQUIRED_ERROR = 'Guarda las comunas del equipo para continuar'
export const RIVAL_REQUIRED_ERROR = 'Elige un equipo rival'
export const VENUE_REQUIRED_ERROR = 'Elige una cancha'
const TEAMS_LOAD_ERROR = 'No pudimos cargar tus equipos.'
const SUBMIT_FALLBACK_ERROR = 'No pudimos enviar la propuesta. Intenta de nuevo en unos minutos.'
const COMUNAS_SAVE_FALLBACK_ERROR = 'No pudimos guardar las comunas. Intenta de nuevo.'
export const DAY_REQUIRED_ERROR = 'Elige el día del partido'
export const SLOT_REQUIRED_ERROR = 'Elige la hora de inicio'
const MATCH_MAX_START_MS = MATCH_MAX_START_DAYS * 24 * 60 * 60 * 1000

const STEP_HEADING_ID = 'new-match-step-heading'
const TEAMS_FIELDSET_ID = 'new-match-team'
const COMUNAS_INPUT_ID = 'team-comunas'

/** Campo del BE (400 errors[]) → paso del formulario y elemento a enfocar. */
const FIELD_STEPS: Record<string, { step: number; focus: string }> = {
  proposerTeamId: { step: TEAM_STEP, focus: STEP_HEADING_ID },
  rivalTeamId: { step: RIVAL_STEP, focus: STEP_HEADING_ID },
  venueId: { step: VENUE_STEP, focus: STEP_HEADING_ID },
  startAt: { step: VENUE_STEP, focus: MATCH_START_ID },
  endAt: { step: VENUE_STEP, focus: MATCH_DURATION_ID },
}

/** Mensajes técnicos del BE para fechas ("startAt debe ser una fecha ISO 8601…"): no se muestran. */
const TECHNICAL_SCHEDULE_MESSAGE = /startAt|endAt|ISO 8601/

type ScheduleErrors = { day?: string; startAt?: string }

/**
 * Validación del horario elegido (SCRUM-63): día e inicio requeridos; el inicio no
 * puede haber pasado, superar 1 año ni cruzarse con un bloque ocupado.
 */
function validateSlot(
  dayKey: string,
  startIso: string,
  duration: number,
  blocks: readonly OccupancyBlock[],
  now: Date,
): ScheduleErrors {
  if (dayKey === '') {
    return { day: DAY_REQUIRED_ERROR, startAt: SLOT_REQUIRED_ERROR }
  }
  if (startIso === '') {
    return { startAt: SLOT_REQUIRED_ERROR }
  }
  const start = new Date(startIso)
  const availability = slotAvailability(start, duration, blocks, now)
  if (availability.disabled) {
    return { startAt: availability.reason === 'past' ? START_PAST_ERROR : SLOT_BUSY_ERROR }
  }
  if (start.getTime() > now.getTime() + MATCH_MAX_START_MS) {
    return { startAt: START_HORIZON_ERROR }
  }
  return {}
}

type TeamsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; teams: TeamSummary[] }

type FieldErrors = Partial<
  Record<'teamId' | 'comunaIds' | 'rivalTeamId' | 'venueId' | 'day' | 'startAt' | 'endAt', string>
>


/** /partidos/nuevo — propuesta en 4 pasos: equipo, rival, cancha y horario, confirmar. */
export function NewMatch() {
  const { accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const presetTeamId = searchParams.get('teamId')
  // SCRUM-118: "Jugar aquí" desde una cancha llega con `?venueId=`.
  const presetVenueId = searchParams.get('venueId')

  const [teamsState, setTeamsState] = useState<TeamsState>({ status: 'loading' })
  const [teamsRetry, setTeamsRetry] = useState(0)
  const [teamId, setTeamId] = useState('')
  /** Equipos que la API de rivales reportó sin comunas (`teamHasComunas=false`). */
  const [noComunasTeams, setNoComunasTeams] = useState<readonly string[]>([])
  const [comunaDraft, setComunaDraft] = useState<string[]>([])
  const [savingComunas, setSavingComunas] = useState(false)
  const [comunasSaved, setComunasSaved] = useState(false)
  const [rival, setRival] = useState<RivalTeam | null>(null)
  const [venueChoice, setVenue] = useState<VenueSummary | null>(null)
  const [presetVenue, setPresetVenue] = useState<VenueDetail | null>(null)
  // SCRUM-63: día en Chile (hoy por defecto), duración en bloques e inicio elegido (ISO UTC).
  const [bounds] = useState(() => dayBounds())
  const [dayKey, setDayKey] = useState(bounds.min)
  const [duration, setDuration] = useState<number>(MATCH_DEFAULT_DURATION_MINUTES)
  const [startIso, setStartIso] = useState('')
  const [step, setStep] = useState(TEAM_STEP)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [generalError, setGeneralError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  // Pedido de foco: objeto nuevo solo al cambiar de paso o ante errores nuevos.
  const [focusRequest, setFocusRequest] = useState<{ target: string } | null>(null)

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
        const captainTeams = teams.filter((team) => team.myRole === 'capitan')
        setTeamsState({ status: 'ready', teams: captainTeams })
        // Preselección: ?teamId= (si lo capitaneo) o el único equipo que capitaneo.
        const preset = captainTeams.find((team) => team.id === presetTeamId)
        if (preset) {
          setTeamId(preset.id)
        } else if (captainTeams.length === 1) {
          setTeamId(captainTeams[0].id)
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) {
          return
        }
        setTeamsState({ status: 'error', message: errorMessage(error, TEAMS_LOAD_ERROR) })
      })
    return () => controller.abort()
  }, [accessToken, presetTeamId, teamsRetry, logoutOn401])

  // SCRUM-118: la cancha de `?venueId=` se lee una vez; si falla, se ignora (paso normal).
  useEffect(() => {
    if (accessToken === null || !presetVenueId) {
      return undefined
    }
    const controller = new AbortController()
    getVenue(presetVenueId, accessToken, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setPresetVenue(data)
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) logoutOn401(error)
      })
    return () => controller.abort()
  }, [accessToken, presetVenueId, logoutOn401])

  useEffect(() => {
    if (focusRequest) {
      document.getElementById(focusRequest.target)?.focus()
    }
  }, [focusRequest])

  const onTeamWithoutComunas = useCallback(() => {
    // La API de rivales dice que el equipo no tiene comunas: se vuelve al paso 1 para pedirlas.
    setNoComunasTeams((current) => (current.includes(teamId) ? current : [...current, teamId]))
    setComunasSaved(false)
    setStep(TEAM_STEP)
    setFieldErrors({ comunaIds: COMUNAS_REQUIRED_ERROR })
    setFocusRequest({ target: STEP_HEADING_ID })
  }, [teamId])

  const teams = teamsState.status === 'ready' ? teamsState.teams : []
  const team = teams.find((item) => item.id === teamId) ?? null
  // La cancha preseleccionada vale solo si es del deporte del equipo y no está archivada; una
  // elección manual en el paso "Cancha y horario" la reemplaza.
  const presetFits =
    presetVenue !== null && team !== null && !presetVenue.archived && presetVenue.sports.includes(team.sport)
  const venue = venueChoice ?? (presetFits ? presetVenue : null)

  // Ocupación de la cancha para el día elegido: solo desde el paso "Cancha y horario".
  const { state: occupancy, reload: reloadOccupancy } = useVenueOccupancy(
    accessToken,
    step >= VENUE_STEP && venue !== null ? venue.id : null,
    dayKey,
  )

  if (accessToken === null) {
    return null // RequireAuth redirige; defensivo.
  }
  const token = accessToken
  const now = new Date()
  const blocks = occupancy.status === 'ready' ? occupancy.blocks : []
  // Un inicio que pasó a chocar (otra duración, ocupación recargada) o que ya pasó queda
  // deseleccionado, con su error de campo.
  const slotErrors = validateSlot(dayKey, startIso, duration, blocks, now)
  const selectedStart = startIso !== '' && slotErrors.startAt === undefined ? startIso : ''
  const startConflict = startIso !== '' ? slotErrors.startAt : undefined
  const teamNeedsComunas = team !== null && (team.comunas.length === 0 || noComunasTeams.includes(team.id))
  const sportLabel = team ? SPORT_LABELS[team.sport] : ''
  const isFinalStep = step === CONFIRM_STEP

  function clearError(key: keyof FieldErrors): void {
    setFieldErrors((current) => {
      if (current[key] === undefined) {
        return current
      }
      const next = { ...current }
      delete next[key]
      return next
    })
  }

  function selectTeam(id: string): void {
    if (id === teamId) {
      return
    }
    setTeamId(id)
    // Otro equipo → otro deporte y otras comunas: el rival y la cancha elegidos ya no valen.
    setRival(null)
    setVenue(null)
    setComunaDraft([])
    setComunasSaved(false)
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
    setGeneralError(null)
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
      setNoComunasTeams((current) => current.filter((id) => id !== updated.id))
      setComunaDraft([])
      clearError('comunaIds')
      clearError('teamId')
      setComunasSaved(true)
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
    setDayKey(value)
    // Otro día → otra grilla: el inicio elegido ya no vale.
    setStartIso('')
    clearError('day')
    clearError('startAt')
  }

  function onStartChange(iso: string): void {
    setStartIso(iso)
    clearError('startAt')
    clearError('endAt')
  }

  function onDurationChange(minutes: number): void {
    setDuration(minutes)
    clearError('endAt')
    clearError('startAt')
  }

  /** Errores del horario y el elemento a enfocar (primero el día, luego el inicio). */
  function scheduleCheck(): { errors: FieldErrors; focus: string | null } {
    const errors: FieldErrors = { ...validateSlot(dayKey, startIso, duration, blocks, new Date()) }
    const focus = errors.day ? MATCH_DAY_ID : errors.startAt ? MATCH_START_ID : null
    return { errors, focus }
  }

  /** Errores del paso actual (validación del cliente). */
  function stepErrors(): { errors: FieldErrors; focus: string | null } {
    if (step === TEAM_STEP) {
      if (team === null) {
        return { errors: { teamId: TEAM_REQUIRED_ERROR }, focus: TEAMS_FIELDSET_ID }
      }
      if (teamNeedsComunas) {
        return { errors: { comunaIds: COMUNAS_REQUIRED_ERROR }, focus: COMUNAS_INPUT_ID }
      }
    }
    if (step === RIVAL_STEP && rival === null) {
      return { errors: { rivalTeamId: RIVAL_REQUIRED_ERROR }, focus: STEP_HEADING_ID }
    }
    if (step === VENUE_STEP) {
      const schedule = scheduleCheck()
      if (venue === null) {
        return { errors: { ...schedule.errors, venueId: VENUE_REQUIRED_ERROR }, focus: STEP_HEADING_ID }
      }
      return schedule
    }
    return { errors: {}, focus: null }
  }

  function goNext(): void {
    const { errors, focus } = stepErrors()
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      setGeneralError(null)
      if (focus) {
        setFocusRequest({ target: focus })
      }
      return
    }
    setFieldErrors({})
    setGeneralError(null)
    setStep((current) => Math.min(current + 1, CONFIRM_STEP))
    setFocusRequest({ target: STEP_HEADING_ID })
  }

  function goBack(): void {
    setFieldErrors({})
    setGeneralError(null)
    setStep((current) => Math.max(current - 1, TEAM_STEP))
    setFocusRequest({ target: STEP_HEADING_ID })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    // Enter en un input dispara el submit implícito del form: solo el paso final envía.
    if (!isFinalStep || submitting || team === null || rival === null || venue === null) {
      return
    }
    setGeneralError(null)
    // El usuario pudo quedarse en el resumen hasta que el inicio pasó: se revalida antes del POST.
    const schedule = scheduleCheck()
    if (schedule.focus !== null) {
      setFieldErrors(schedule.errors)
      setStep(VENUE_STEP)
      setFocusRequest({ target: schedule.focus })
      return
    }
    setFieldErrors({})
    setSubmitting(true)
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
      showToast('Propuesta enviada')
      // replace: "Atrás" desde el detalle no debe volver a un formulario ya enviado.
      navigate(matchDetailPath(match.id), { replace: true })
    } catch (error) {
      setSubmitting(false)
      if (logoutOn401(error)) {
        return
      }
      if (error instanceof ApiError && error.status === 400 && error.errors.length > 0) {
        applyServerErrors(error)
        return
      }
      // 409 "la cancha ya tiene un partido confirmado en ese horario": se vuelve al paso del
      // horario con el mensaje del BE y se recarga la ocupación para ver el bloque tomado.
      if (isConflictError(error)) {
        setGeneralError(error.message)
        setStep(VENUE_STEP)
        reloadOccupancy()
        setFocusRequest({ target: STEP_HEADING_ID })
        return
      }
      setGeneralError(errorMessage(error, SUBMIT_FALLBACK_ERROR))
    }
  }

  /** 400 con errors[]: cada campo vuelve a su paso; `sport` (u otros) → banner general. */
  function applyServerErrors(error: ApiError): void {
    const mapped: FieldErrors = {}
    let target: { step: number; focus: string } | null = null
    const general: string[] = []
    // Los mensajes técnicos del BE para fechas ("startAt debe ser una fecha ISO 8601…") no se
    // muestran: van los del cliente (revalidando con la hora actual). Los legibles (":00 o :30",
    // "60, 90 o 120 minutos") sí.
    const schedule = validateSlot(dayKey, startIso, duration, blocks, new Date())
    // SCRUM-115: si el BE rechaza por horizonte y el cliente no lo detectó (reloj desfasado),
    // se muestra el mensaje de horizonte y nunca el de "futuro".
    const serverStartHorizon = error.errors.some(
      (item) => item.field === 'startAt' && item.message === BACKEND_START_HORIZON_MESSAGE,
    )
    const readable = (message: string, fallback: string) => (TECHNICAL_SCHEDULE_MESSAGE.test(message) ? fallback : message)
    const scheduleMessage = (item: { field: string; message: string }): string | undefined => {
      if (item.field === 'startAt') {
        return schedule.startAt ?? (serverStartHorizon ? START_HORIZON_ERROR : readable(item.message, START_PAST_ERROR))
      }
      if (item.field === 'endAt') {
        return readable(item.message, END_BEFORE_START_ERROR)
      }
      return undefined
    }
    for (const item of error.errors) {
      const location = FIELD_STEPS[item.field]
      if (!location) {
        general.push(item.message)
        continue
      }
      const key = item.field === 'proposerTeamId' ? 'teamId' : (item.field as keyof FieldErrors)
      if (mapped[key] === undefined) {
        mapped[key] = scheduleMessage(item) ?? item.message
      }
      if (target === null || location.step < target.step) {
        target = location
      }
    }
    setFieldErrors(mapped)
    setGeneralError(general.length > 0 ? general.join(' ') : target === null ? errorMessage(error) : null)
    if (target !== null) {
      setStep(target.step)
      setFocusRequest({ target: target.focus })
    }
  }

  // Errores del horario: los del envío/BE pisan al conflicto derivado del inicio elegido.
  const startError = fieldErrors.startAt ?? startConflict

  return (
    <Page
      width="narrow"
      overlap
      header={<CourtHeader width="narrow" overlap back={{ to: ROUTES.matches, label: 'Partidos' }} title="Proponer partido" />}
    >
      <div className={`p-4 sm:p-6 ${CARD_CLASS}`}>
        {teamsState.status === 'ready' && teams.length > 0 ? (
          <>
            <h2 id={STEP_HEADING_ID} tabIndex={-1} className="mb-4 text-base font-bold text-asfalto">
              Paso {step + 1} de {NEW_MATCH_STEPS.length}: {NEW_MATCH_STEPS[step]}
            </h2>
            <Stepper steps={NEW_MATCH_STEPS} current={step} />
          </>
        ) : null}

        {generalError ? <Banner className="mt-4">{generalError}</Banner> : null}

        {teamsState.status === 'loading' ? <Spinner label="Cargando tus equipos" /> : null}

        {teamsState.status === 'error' ? (
          <Banner
            onRetry={() => {
              setTeamsState({ status: 'loading' })
              setTeamsRetry((value) => value + 1)
            }}
          >
            {teamsState.message}
          </Banner>
        ) : null}

        {teamsState.status === 'ready' && teams.length === 0 ? (
          <div className="rounded-cancha border-l-4 border-linea bg-superficie p-4 text-base">
            <p className="font-bold">{NOT_CAPTAIN_MESSAGE}</p>
            <Link to={ROUTES.teamsNew} className={`mt-4 ${buttonClass('primary')}`}>
              Crear equipo
            </Link>
          </div>
        ) : null}

        {teamsState.status === 'ready' && teams.length > 0 ? (
          <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
            {step === TEAM_STEP ? (
              <div className="space-y-4">
                <fieldset
                  id={TEAMS_FIELDSET_ID}
                  tabIndex={-1}
                  aria-describedby={fieldErrors.teamId ? 'team-error' : undefined}
                  className="focus:outline-none"
                >
                  <legend className={`mb-2 ${LABEL_CLASS}`}>
                    ¿Con qué equipo propones el partido?
                  </legend>
                  <ul className="space-y-2">
                    {teams.map((item) => {
                      const inputId = `team-option-${item.id}`
                      return (
                        <li
                          key={item.id}
                          className={`items-center ${RADIO_CARD_CLASS}`}
                        >
                          <input
                            id={inputId}
                            type="radio"
                            name="team"
                            value={item.id}
                            checked={teamId === item.id}
                            onChange={() => selectTeam(item.id)}
                            disabled={submitting}
                            aria-describedby={`team-sport-${item.id}`}
                            className={RADIO_INPUT_CLASS}
                          />
                          <span aria-hidden="true" className="shrink-0">
                            <TeamAvatar name={item.name} sport={item.sport} logoUrl={item.logoUrl} className="h-10 w-10 text-base" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <label
                              htmlFor={inputId}
                              className="block cursor-pointer text-base font-bold break-words text-asfalto after:absolute after:inset-0 after:content-['']"
                            >
                              {item.name}
                            </label>
                            <p id={`team-sport-${item.id}`} className="text-sm text-tiza">
                              {SPORT_LABELS[item.sport]}
                              {item.comunas.length === 0 ? ' · Sin comunas' : ''}
                            </p>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                  {fieldErrors.teamId ? (
                    <FieldError id="team-error" className="mt-1.5">
                      {fieldErrors.teamId}
                    </FieldError>
                  ) : null}
                </fieldset>

                {team !== null && teamNeedsComunas ? (
                  <section
                    aria-labelledby="team-comunas-title"
                    className="space-y-3 rounded-cancha border-2 border-linea bg-superficie p-4"
                  >
                    <h3 id="team-comunas-title" className="text-base font-bold text-asfalto">
                      Completa las comunas de {team.name}
                    </h3>
                    <p className="text-sm text-tiza">
                      Las usamos para sugerirte rivales y canchas cercanas. Solo el capitán puede cambiarlas.
                    </p>
                    <ComunaPicker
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
                    />
                    <Button
                      variant="secondary"
                      onClick={() => void saveComunas()}
                      disabled={savingComunas}
                      className="w-full sm:w-auto"
                    >
                      {savingComunas ? 'Guardando…' : 'Guardar comunas del equipo'}
                    </Button>
                  </section>
                ) : null}

                {team !== null && !teamNeedsComunas ? (
                  <div className="space-y-1">
                    {comunasSaved ? (
                      <p role="status" className="text-base font-bold text-pasto">
                        Comunas guardadas
                      </p>
                    ) : null}
                    <ComunaChips comunas={team.comunas} label={`Comunas de ${team.name}`} />
                  </div>
                ) : null}
              </div>
            ) : null}

            {step === RIVAL_STEP && team !== null ? (
              <RivalPicker
                accessToken={token}
                teamId={team.id}
                sportLabel={sportLabel}
                selected={rival}
                onSelect={(selected) => {
                  setRival(selected)
                  clearError('rivalTeamId')
                }}
                onTeamWithoutComunas={onTeamWithoutComunas}
                error={fieldErrors.rivalTeamId}
                disabled={submitting}
              />
            ) : null}

            {step === VENUE_STEP && team !== null ? (
              <div className="space-y-6">
                <section aria-labelledby="venue-title" className="space-y-2">
                  <h3 id="venue-title" className="text-t3 titulo">
                    Cancha
                  </h3>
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
                  />
                </section>
                <MatchSlotPicker
                  dayKey={dayKey}
                  minDay={bounds.min}
                  maxDay={bounds.max}
                  onDayChange={onDayChange}
                  duration={duration}
                  onDurationChange={onDurationChange}
                  selectedStart={selectedStart}
                  onStartChange={onStartChange}
                  hasVenue={venue !== null}
                  occupancy={occupancy}
                  onRetryOccupancy={reloadOccupancy}
                  errors={{ day: fieldErrors.day, startAt: startError, endAt: fieldErrors.endAt }}
                  disabled={submitting}
                  now={now}
                />
              </div>
            ) : null}

            {isFinalStep && team !== null && rival !== null && venue !== null ? (
              <div className="rounded-cancha border-2 border-borde">
                <h3 className="px-4 pt-3 text-t3 titulo">Resumen</h3>
                <div className="px-4 pt-4 pb-3">
                  <MatchupSplit
                    left={{ name: team.name, caption: MATCH_SIDE_LABELS.proponente }}
                    right={{ name: rival.name, caption: MATCH_SIDE_LABELS.rival }}
                  />
                </div>
                <dl className="divide-y-2 divide-losa border-t-2 border-losa px-4 text-base">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                    <dt className="text-tiza">Deporte</dt>
                    <dd className="font-bold">{sportLabel}</dd>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                    <dt className="text-tiza">Cancha</dt>
                    <dd className="min-w-0 text-right font-bold break-words">
                      {venue.name} · {venue.comuna ? `${venue.comuna.nombre}, ${venue.city}` : venue.city}
                    </dd>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                    <dt className="text-tiza">Fecha y hora</dt>
                    <dd className="text-right font-bold">
                      {formatSantiagoRange(new Date(startIso), slotEnd(new Date(startIso), duration))}
                    </dd>
                  </div>
                </dl>
                <p className="border-t-2 border-losa px-4 py-3 text-sm text-tiza">
                  El capitán de {rival.name} va a recibir la propuesta para aceptarla o rechazarla.
                </p>
              </div>
            ) : null}

            <div className="sticky bottom-0 z-20 -mx-4 flex items-center gap-3 border-t-2 border-losa bg-superficie px-4 py-3 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:py-0">
              {step > TEAM_STEP ? (
                <Button key="back" variant="quiet" onClick={goBack} disabled={submitting}>
                  Atrás
                </Button>
              ) : null}
              {/* keys distintas: React no debe reusar el nodo y cambiarle type button→submit
                  dentro del mismo clic (en navegadores eso dispara el submit al llegar al paso 4). */}
              {!isFinalStep ? (
                <button
                  key="next"
                  type="button"
                  onClick={goNext}
                  disabled={submitting || savingComunas}
                  className={`flex-1 ${buttonClass('primary')}`}
                >
                  Siguiente
                </button>
              ) : (
                <button
                  key="confirm"
                  type="submit"
                  disabled={submitting}
                  className={`flex-1 ${buttonClass('primary')}`}
                >
                  {submitting ? 'Enviando…' : 'Enviar propuesta'}
                </button>
              )}
            </div>
          </form>
        ) : null}
      </div>
    </Page>
  )
}
