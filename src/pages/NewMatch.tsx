import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ComunaChips } from '../components/ComunaChips'
import { ComunaPicker } from '../components/ComunaPicker'
import { MatchVenuePicker } from '../components/MatchVenuePicker'
import { RivalPicker } from '../components/RivalPicker'
import { Spinner } from '../components/Spinner'
import { Stepper } from '../components/Stepper'
import { TeamAvatar } from '../components/TeamAvatar'
import { ROUTES, matchDetailPath } from '../constants/routes'
import { SPORT_LABELS } from '../constants/teams'
import { useAuth } from '../context/auth-context'
import { useToast } from '../context/toast-context'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { COMUNAS_COUNT_ERROR, COMUNAS_MAX } from '../services/comunas'
import { createMatch } from '../services/matches'
import { listTeams, updateTeam } from '../services/teams'
import type { RivalTeam, TeamSummary } from '../services/teams'
import type { VenueSummary } from '../services/venues'
import { errorMessage } from '../utils/errors'
import {
  END_BEFORE_START_ERROR,
  MATCH_DEFAULT_DURATION_MINUTES,
  START_PAST_ERROR,
  addMinutesToLocalInput,
  formatMatchRange,
  localInputToIso,
  toLocalInputValue,
  validateSchedule,
} from '../utils/matchSchedule'
import type { ScheduleErrors } from '../utils/matchSchedule'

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

const STEP_HEADING_ID = 'new-match-step-heading'
const TEAMS_FIELDSET_ID = 'new-match-team'
const COMUNAS_INPUT_ID = 'team-comunas'

/** Campo del BE (400 errors[]) → paso del formulario y elemento a enfocar. */
const FIELD_STEPS: Record<string, { step: number; focus: string }> = {
  proposerTeamId: { step: TEAM_STEP, focus: STEP_HEADING_ID },
  rivalTeamId: { step: RIVAL_STEP, focus: STEP_HEADING_ID },
  venueId: { step: VENUE_STEP, focus: STEP_HEADING_ID },
  startAt: { step: VENUE_STEP, focus: 'match-start' },
  endAt: { step: VENUE_STEP, focus: 'match-end' },
}

type TeamsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; teams: TeamSummary[] }

type FieldErrors = Partial<Record<'teamId' | 'comunaIds' | 'rivalTeamId' | 'venueId' | 'startAt' | 'endAt', string>>

const INPUT_CLASS =
  'h-11 w-full min-w-0 rounded-md border border-gray-300 bg-white px-3 text-base text-gray-900 focus:border-indigo-600 focus:outline-2 focus:outline-indigo-600 disabled:bg-gray-100'

/** /partidos/nuevo — propuesta en 4 pasos: equipo, rival, cancha y horario, confirmar. */
export function NewMatch() {
  const { accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const presetTeamId = searchParams.get('teamId')

  const [teamsState, setTeamsState] = useState<TeamsState>({ status: 'loading' })
  const [teamsRetry, setTeamsRetry] = useState(0)
  const [teamId, setTeamId] = useState('')
  /** Equipos que la API de rivales reportó sin comunas (`teamHasComunas=false`). */
  const [noComunasTeams, setNoComunasTeams] = useState<readonly string[]>([])
  const [comunaDraft, setComunaDraft] = useState<string[]>([])
  const [savingComunas, setSavingComunas] = useState(false)
  const [comunasSaved, setComunasSaved] = useState(false)
  const [rival, setRival] = useState<RivalTeam | null>(null)
  const [venue, setVenue] = useState<VenueSummary | null>(null)
  const [startAt, setStartAt] = useState('')
  const [endAt, setEndAt] = useState('')
  const [endEdited, setEndEdited] = useState(false)
  const [scheduleTouched, setScheduleTouched] = useState<{ startAt?: boolean; endAt?: boolean }>({})
  const [scheduleErrors, setScheduleErrors] = useState<ScheduleErrors>({})
  const [minStart] = useState(() => toLocalInputValue(new Date()))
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

  if (accessToken === null) {
    return null // RequireAuth redirige; defensivo.
  }
  const token = accessToken

  const teams = teamsState.status === 'ready' ? teamsState.teams : []
  const team = teams.find((item) => item.id === teamId) ?? null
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

  function updateSchedule(nextStart: string, nextEnd: string, touched: { startAt?: boolean; endAt?: boolean }): void {
    setStartAt(nextStart)
    setEndAt(nextEnd)
    setScheduleTouched(touched)
    setScheduleErrors(validateSchedule(nextStart, nextEnd))
    clearError('startAt')
    clearError('endAt')
  }

  function onStartChange(value: string): void {
    // Con el fin vacío se sugiere una duración de 90 minutos.
    // Mientras el usuario no edite el fin, este sigue al inicio (+90 min).
    const nextEnd =
      (endAt === '' || !endEdited) && value !== '' ? addMinutesToLocalInput(value, MATCH_DEFAULT_DURATION_MINUTES) : endAt
    updateSchedule(value, nextEnd, { ...scheduleTouched, startAt: true })
  }

  function onEndChange(value: string): void {
    setEndEdited(true)
    updateSchedule(startAt, value, { ...scheduleTouched, endAt: true })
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
      const errors: FieldErrors = { ...validateSchedule(startAt, endAt) }
      if (venue === null) {
        errors.venueId = VENUE_REQUIRED_ERROR
      }
      const focus = errors.venueId ? STEP_HEADING_ID : errors.startAt ? 'match-start' : errors.endAt ? 'match-end' : null
      return { errors, focus }
    }
    return { errors: {}, focus: null }
  }

  function goNext(): void {
    const { errors, focus } = stepErrors()
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      if (step === VENUE_STEP) {
        setScheduleTouched({ startAt: true, endAt: true })
        setScheduleErrors(validateSchedule(startAt, endAt))
      }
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
    const schedule = validateSchedule(startAt, endAt)
    if (schedule.startAt || schedule.endAt) {
      setFieldErrors(schedule)
      setScheduleErrors(schedule)
      setScheduleTouched({ startAt: true, endAt: true })
      setStep(VENUE_STEP)
      setFocusRequest({ target: schedule.startAt ? 'match-start' : 'match-end' })
      return
    }
    setFieldErrors({})
    setSubmitting(true)
    try {
      const match = await createMatch(token, {
        sport: team.sport,
        venueId: venue.id,
        startAt: localInputToIso(startAt),
        endAt: localInputToIso(endAt),
        proposerTeamId: team.id,
        rivalTeamId: rival.id,
      })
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
      setGeneralError(errorMessage(error, SUBMIT_FALLBACK_ERROR))
    }
  }

  /** 400 con errors[]: cada campo vuelve a su paso; `sport` (u otros) → banner general. */
  function applyServerErrors(error: ApiError): void {
    const mapped: FieldErrors = {}
    let target: { step: number; focus: string } | null = null
    const general: string[] = []
    // Los mensajes del BE para fechas son técnicos ("startAt debe ser una fecha ISO 8601…"):
    // se muestran los propios del cliente (revalidando con la hora actual).
    const schedule = validateSchedule(startAt, endAt)
    const scheduleMessages: Partial<Record<string, string>> = {
      startAt: schedule.startAt ?? START_PAST_ERROR,
      endAt: schedule.endAt ?? END_BEFORE_START_ERROR,
    }
    for (const item of error.errors) {
      const location = FIELD_STEPS[item.field]
      if (!location) {
        general.push(item.message)
        continue
      }
      const key = item.field === 'proposerTeamId' ? 'teamId' : (item.field as keyof FieldErrors)
      if (mapped[key] === undefined) {
        mapped[key] = scheduleMessages[item.field] ?? item.message
      }
      if (target === null || location.step < target.step) {
        target = location
      }
    }
    setFieldErrors(mapped)
    if (mapped.startAt || mapped.endAt) {
      setScheduleTouched({ startAt: true, endAt: true })
    }
    setGeneralError(general.length > 0 ? general.join(' ') : target === null ? errorMessage(error) : null)
    if (target !== null) {
      setStep(target.step)
      setFocusRequest({ target: target.focus })
    }
  }

  // Errores del horario: los del BE pisan a los del cliente; los del cliente solo si el campo se tocó.
  const startError = fieldErrors.startAt ?? (scheduleTouched.startAt ? scheduleErrors.startAt : undefined)
  const endError = fieldErrors.endAt ?? (scheduleTouched.endAt ? scheduleErrors.endAt : undefined)

  return (
    <main className="flex min-h-screen items-start justify-center bg-gray-50 p-4">
      <div className="w-full max-w-xl rounded-lg border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
        <Link to={ROUTES.matches} className="mb-3 inline-block text-sm font-medium text-indigo-600 hover:text-indigo-700">
          ← Partidos
        </Link>
        <h1 className="mb-1 text-2xl font-bold text-gray-900">Proponer partido</h1>
        {teamsState.status === 'ready' && teams.length > 0 ? (
          <>
            <h2
              id={STEP_HEADING_ID}
              tabIndex={-1}
              className="mb-4 text-sm font-medium text-gray-500 focus:outline-none focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              Paso {step + 1} de {NEW_MATCH_STEPS.length}: {NEW_MATCH_STEPS[step]}
            </h2>
            <Stepper steps={NEW_MATCH_STEPS} current={step} />
          </>
        ) : null}

        {generalError ? (
          <div role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
            {generalError}
          </div>
        ) : null}

        {teamsState.status === 'loading' ? <Spinner label="Cargando tus equipos" /> : null}

        {teamsState.status === 'error' ? (
          <div
            role="alert"
            className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
          >
            {teamsState.message}
            <button
              type="button"
              onClick={() => {
                setTeamsState({ status: 'loading' })
                setTeamsRetry((value) => value + 1)
              }}
              className="h-11 rounded-md border border-red-300 bg-white px-3 font-medium text-red-600 hover:bg-red-100"
            >
              Reintentar
            </button>
          </div>
        ) : null}

        {teamsState.status === 'ready' && teams.length === 0 ? (
          <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            <p className="font-medium">{NOT_CAPTAIN_MESSAGE}</p>
            <Link
              to={ROUTES.teamsNew}
              className="mt-3 inline-flex h-11 items-center rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700"
            >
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
                  <legend className="mb-2 block text-sm font-medium text-gray-700">
                    ¿Con qué equipo propones el partido?
                  </legend>
                  <ul className="space-y-2">
                    {teams.map((item) => {
                      const inputId = `team-option-${item.id}`
                      return (
                        <li
                          key={item.id}
                          className="relative flex items-center gap-3 rounded-lg border border-gray-200 bg-white p-3 hover:bg-gray-50 has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-indigo-600"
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
                            className="relative z-10 h-5 w-5 shrink-0 accent-indigo-600 focus:outline-none"
                          />
                          <span aria-hidden="true" className="shrink-0">
                            <TeamAvatar name={item.name} sport={item.sport} logoUrl={item.logoUrl} className="h-10 w-10 text-base" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <label
                              htmlFor={inputId}
                              className="block cursor-pointer font-semibold break-words text-gray-900 after:absolute after:inset-0 after:content-['']"
                            >
                              {item.name}
                            </label>
                            <p id={`team-sport-${item.id}`} className="text-sm text-gray-500">
                              {SPORT_LABELS[item.sport]}
                              {item.comunas.length === 0 ? ' · Sin comunas' : ''}
                            </p>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                  {fieldErrors.teamId ? (
                    <p id="team-error" role="alert" className="mt-1 text-sm text-red-600">
                      {fieldErrors.teamId}
                    </p>
                  ) : null}
                </fieldset>

                {team !== null && teamNeedsComunas ? (
                  <section
                    aria-labelledby="team-comunas-title"
                    className="space-y-3 rounded-md border border-amber-200 bg-amber-50 p-4"
                  >
                    <h3 id="team-comunas-title" className="text-sm font-semibold text-amber-800">
                      Completa las comunas de {team.name}
                    </h3>
                    <p className="text-sm text-amber-800">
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
                    <button
                      type="button"
                      onClick={() => void saveComunas()}
                      disabled={savingComunas}
                      className="h-11 w-full rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 sm:w-auto"
                    >
                      {savingComunas ? 'Guardando…' : 'Guardar comunas del equipo'}
                    </button>
                  </section>
                ) : null}

                {team !== null && !teamNeedsComunas ? (
                  <div className="space-y-1">
                    {comunasSaved ? (
                      <p role="status" className="text-sm font-medium text-indigo-700">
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
              <div className="space-y-4">
                <fieldset className="space-y-3">
                  <legend className="text-sm font-medium text-gray-700">Horario</legend>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="min-w-0 space-y-1">
                      <label htmlFor="match-start" className="block text-sm font-medium text-gray-700">
                        Inicio
                      </label>
                      <input
                        id="match-start"
                        type="datetime-local"
                        value={startAt}
                        min={minStart}
                        onChange={(event) => onStartChange(event.target.value)}
                        disabled={submitting}
                        aria-invalid={startError ? true : undefined}
                        aria-describedby={startError ? 'match-start-error' : undefined}
                        className={INPUT_CLASS}
                      />
                      {startError ? (
                        <p id="match-start-error" role="alert" className="text-sm text-red-600">
                          {startError}
                        </p>
                      ) : null}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <label htmlFor="match-end" className="block text-sm font-medium text-gray-700">
                        Fin
                      </label>
                      <input
                        id="match-end"
                        type="datetime-local"
                        value={endAt}
                        min={startAt || minStart}
                        onChange={(event) => onEndChange(event.target.value)}
                        disabled={submitting}
                        aria-invalid={endError ? true : undefined}
                        aria-describedby={endError ? 'match-end-error' : 'match-end-hint'}
                        className={INPUT_CLASS}
                      />
                      {endError ? (
                        <p id="match-end-error" role="alert" className="text-sm text-red-600">
                          {endError}
                        </p>
                      ) : (
                        <p id="match-end-hint" className="text-sm text-gray-500">
                          Entre 15 minutos y 6 horas
                        </p>
                      )}
                    </div>
                  </div>
                </fieldset>
                <section aria-labelledby="venue-title" className="space-y-2">
                  <h3 id="venue-title" className="text-sm font-medium text-gray-700">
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
              </div>
            ) : null}

            {isFinalStep && team !== null && rival !== null && venue !== null ? (
              <div className="space-y-3 rounded-md border border-gray-200 bg-gray-50 p-4">
                <h3 className="text-sm font-semibold text-gray-900">Resumen</h3>
                <dl className="space-y-2 text-sm">
                  <div>
                    <dt className="font-medium text-gray-500">Partido</dt>
                    <dd className="break-words text-gray-900">
                      <strong>{team.name}</strong> vs <strong>{rival.name}</strong>
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-gray-500">Deporte</dt>
                    <dd className="text-gray-900">{sportLabel}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-gray-500">Cancha</dt>
                    <dd className="break-words text-gray-900">
                      {venue.name} · {venue.comuna ? `${venue.comuna.nombre}, ${venue.city}` : venue.city}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-gray-500">Fecha y hora</dt>
                    <dd className="text-gray-900">
                      {formatMatchRange(localInputToIso(startAt), localInputToIso(endAt))}
                    </dd>
                  </div>
                </dl>
                <p className="text-sm text-gray-500">
                  El capitán de {rival.name} va a recibir la propuesta para aceptarla o rechazarla.
                </p>
              </div>
            ) : null}

            <div className="sticky bottom-0 -mx-4 flex items-center gap-3 border-t border-gray-200 bg-white px-4 py-3 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:py-0">
              {step > TEAM_STEP ? (
                <button
                  key="back"
                  type="button"
                  onClick={goBack}
                  disabled={submitting}
                  className="h-11 rounded-md border border-gray-300 px-4 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60"
                >
                  Atrás
                </button>
              ) : null}
              {/* keys distintas: React no debe reusar el nodo y cambiarle type button→submit
                  dentro del mismo clic (en navegadores eso dispara el submit al llegar al paso 4). */}
              {!isFinalStep ? (
                <button
                  key="next"
                  type="button"
                  onClick={goNext}
                  disabled={submitting || savingComunas}
                  className="h-11 flex-1 rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  Siguiente
                </button>
              ) : (
                <button
                  key="confirm"
                  type="submit"
                  disabled={submitting}
                  className="h-11 flex-1 rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {submitting ? 'Enviando…' : 'Enviar propuesta'}
                </button>
              )}
            </div>
          </form>
        ) : null}
      </div>
    </main>
  )
}
