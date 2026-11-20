import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ComunaPicker } from './ComunaPicker'
import { FormField } from './FormField'
import { TeamFormatPicker } from './TeamFormatPicker'
import { toFootballFormat } from '../constants/formats'
import { SPORT_OPTIONS } from '../constants/teams'
import { Banner } from './ui/Banner'
import { Button } from './ui/Button'
import { FieldError, Label, Select } from './ui/Field'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { COMUNAS_COUNT_ERROR, COMUNAS_MAX } from '../services/comunas'
import type { Comuna } from '../services/comunas'
import type { Sport, TeamFormat } from '../services/teams'
import { errorMessage } from '../utils/errors'
import {
  TEAM_NAME_MAX_LENGTH,
  toFieldErrors,
  validateLogoUrl,
  validateTeamName,
} from '../utils/validation'

export interface TeamFormValues {
  name: string
  sport: Sport
  /** null = sin logo (el PATCH/POST envía `logoUrl: null`). */
  logoUrl: string | null
  /** Ids de comunas elegidas (0..5). Cada página decide si enviarlas (crear: omite si vacías). */
  comunaIds: string[]
  /**
   * SCRUM-221 · Formato elegido en "¿Qué juegan?". Siempre `null` si el deporte no es fútbol (el
   * contrato solo lo acepta con fútbol) o si no se eligió ninguno. Cada página decide si enviarlo.
   */
  format: TeamFormat | null
}

export interface TeamFormProps {
  /** `format` ausente o `null` = ninguna tarjeta elegida (equipo sin formato). */
  initialValues: { name: string; sport: Sport; logoUrl: string; comunaIds: string[]; format?: TeamFormat | null }
  /** Nombres ya conocidos de las comunas iniciales (se muestran antes de que cargue el catálogo). */
  knownComunas?: readonly Comuna[]
  /** true = no se puede quedar sin comunas (editar un equipo que ya tiene: el PATCH exige 1..5). */
  comunasRequired?: boolean
  /** Ayuda bajo el selector de comunas. */
  comunasHint?: string
  /** Valores ya validados y normalizados. Si lanza, el form maneja 401 / 400 / error general. */
  onSubmit: (values: TeamFormValues) => Promise<void>
  submitLabel: string
  submittingLabel: string
  /** Mensaje general cuando el error no es un ApiError. */
  fallbackError: string
  /** Si se pasa, se muestra un botón "Cancelar" junto al submit (layout de modal). */
  onCancel?: () => void
  /**
   * SCRUM-221 · `pizarra`: pantalla "Crear equipo" (artboard `Crear-Equipo`): sobre carbón, deporte
   * en fichas, sin campo de logo y el botón en la barra fija. Requiere montarse en `.pz-app.pzc` con
   * lanzar.css y equipos.css. Sin la prop: aspecto Multicancha de siempre (modal "Editar equipo").
   */
  variant?: 'pizarra'
}

/** Etiqueta de las comunas en la pantalla Pizarra (texto del artboard). */
export const TEAM_COMUNAS_LABEL_PIZARRA = '¿Dónde juegan?'

type FieldName = 'name' | 'sport' | 'format' | 'logoUrl' | 'comunaIds'
type FieldErrors = Partial<Record<FieldName, string>>

/** Orden visual de los campos: decide cuál recibe el foco cuando hay varios errores. */
const FORM_FIELDS = ['name', 'sport', 'format', 'logoUrl', 'comunaIds'] as const

/**
 * Formulario compartido de equipo (crear/editar): nombre · deporte · "¿Qué juegan?" (solo fútbol)
 * · logo · comunas.
 * Política de foco única: al fallar el submit (cliente) o llegar errores 400
 * del backend, el foco va al primer campo con error. Nunca mientras se tipea.
 */
export function TeamForm({
  initialValues,
  onSubmit,
  submitLabel,
  submittingLabel,
  fallbackError,
  onCancel,
  knownComunas,
  comunasRequired = false,
  comunasHint,
  variant,
}: TeamFormProps) {
  const logoutOn401 = useLogoutOn401()
  const pizarra = variant === 'pizarra'
  const [name, setName] = useState(initialValues.name)
  const [sport, setSport] = useState<Sport>(initialValues.sport)
  // Se conserva al cambiar de deporte: si vuelven a fútbol, la tarjeta sigue elegida.
  const [format, setFormat] = useState<TeamFormat | null>(() => toFootballFormat(initialValues.format))
  const [logoUrl, setLogoUrl] = useState(initialValues.logoUrl)
  const [comunaIds, setComunaIds] = useState<string[]>(initialValues.comunaIds)
  const [busy, setBusy] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [generalError, setGeneralError] = useState<string | null>(null)
  // Fallo de red o del servidor (5xx): reenviar tal cual puede resultar; el aviso ofrece "Reintentar".
  const [retryable, setRetryable] = useState(false)
  // Cada pedido de foco es un objeto nuevo: el efecto corre DESPUÉS del render
  // (con los campos ya habilitados; un input disabled no puede recibir foco).
  const [focusRequest, setFocusRequest] = useState<{ field: FieldName } | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  const sportLegendId = useId()
  const sportErrorId = useId()

  useEffect(() => {
    if (focusRequest) {
      formRef.current?.querySelector<HTMLElement>(`#${focusRequest.field}`)?.focus()
    }
  }, [focusRequest])

  // Pizarra: el botón vive en la barra fija, así que el aviso puede quedar fuera de la vista.
  useEffect(() => {
    if (generalError && typeof alertRef.current?.scrollIntoView === 'function') {
      alertRef.current.scrollIntoView({ block: 'nearest' })
    }
  }, [generalError])

  const isFootball = sport === 'futbol'
  const visibleFields = FORM_FIELDS.filter(
    (field) => (field !== 'format' || isFootball) && (field !== 'logoUrl' || !pizarra),
  )

  function showErrors(errors: FieldErrors) {
    setFieldErrors(errors)
    const first = FORM_FIELDS.find((field) => errors[field])
    if (first) {
      setFocusRequest({ field: first })
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) {
      return
    }
    setGeneralError(null)

    const clientErrors: FieldErrors = {}
    const nameError = validateTeamName(name)
    if (nameError) {
      clientErrors.name = nameError
    }
    // Pizarra no muestra el campo de logo: su valor inicial viaja sin validar (no es editable ahí).
    const logoError = pizarra ? null : validateLogoUrl(logoUrl)
    if (logoError) {
      clientErrors.logoUrl = logoError
    }
    if ((comunasRequired && comunaIds.length === 0) || comunaIds.length > COMUNAS_MAX) {
      clientErrors.comunaIds = COMUNAS_COUNT_ERROR
    }
    if (clientErrors.name || clientErrors.logoUrl || clientErrors.comunaIds) {
      showErrors(clientErrors)
      return
    }
    setFieldErrors({})

    setBusy(true)
    try {
      await onSubmit({
        name: name.trim(),
        sport,
        logoUrl: logoUrl.trim() === '' ? null : logoUrl.trim(),
        comunaIds,
        format: isFootball ? format : null,
      })
    } catch (error) {
      // 401: limpia la sesión y RequireAuth redirige al login.
      if (logoutOn401(error)) {
        return
      }
      // Solo los campos que están en pantalla pueden mostrar su error; el resto (p. ej. `format`
      // con otro deporte, o `body`) cae en el aviso general para que el fallo nunca quede mudo.
      const mapped: FieldErrors = error instanceof ApiError ? toFieldErrors(error.errors, visibleFields) : {}
      if (Object.keys(mapped).length > 0) {
        showErrors(mapped)
      } else {
        setRetryable(!(error instanceof ApiError) || error.isNetworkError || (error.status ?? 500) >= 500)
        setGeneralError(errorMessage(error, fallbackError))
      }
    } finally {
      setBusy(false)
    }
  }

  const formatField = isFootball ? (
    <TeamFormatPicker
      value={format}
      onChange={(next) => {
        setFormat(next)
        if (fieldErrors.format) {
          setFieldErrors((current) => ({ ...current, format: undefined }))
        }
      }}
      error={fieldErrors.format}
      disabled={busy}
      variant={variant}
    />
  ) : null

  const comunasField = (
    <ComunaPicker
      id="comunaIds"
      label={pizarra ? TEAM_COMUNAS_LABEL_PIZARRA : 'Comunas del equipo'}
      value={comunaIds}
      onChange={(ids) => {
        setComunaIds(ids)
        if (fieldErrors.comunaIds) {
          setFieldErrors((current) => ({ ...current, comunaIds: undefined }))
        }
      }}
      knownComunas={knownComunas}
      hint={comunasHint}
      error={fieldErrors.comunaIds}
      disabled={busy}
      variant={pizarra ? 'pizarra' : 'default'}
    />
  )

  if (pizarra) {
    return (
      <form ref={formRef} onSubmit={handleSubmit} noValidate className="pzl-panel">
        {generalError ? (
          <div ref={alertRef} role="alert" className="pzl-alert">
            <p className="pzl-alert__text">{generalError}</p>
            {retryable ? (
              <button type="submit" className="pzl-alert__action">
                Reintentar
              </button>
            ) : null}
          </div>
        ) : null}
        <FormField
          id="name"
          name="name"
          label="Nombre del equipo"
          type="text"
          value={name}
          onChange={setName}
          maxLength={TEAM_NAME_MAX_LENGTH}
          error={fieldErrors.name}
          disabled={busy}
          variant="pizarra"
        />
        <fieldset
          id="sport"
          role="radiogroup"
          tabIndex={-1}
          aria-labelledby={sportLegendId}
          aria-describedby={fieldErrors.sport ? sportErrorId : undefined}
          className="pzl-field"
        >
          <legend id={sportLegendId} className="pzc-label">
            Deporte
          </legend>
          <div className="pzc-chips">
            {SPORT_OPTIONS.map((option) => (
              <label key={option.value} className="pzc-filter-chip pze-choice">
                <input
                  type="radio"
                  name="sport"
                  value={option.value}
                  checked={sport === option.value}
                  onChange={() => setSport(option.value)}
                  disabled={busy}
                  className="pzc-sr"
                />
                {option.label}
              </label>
            ))}
          </div>
          {fieldErrors.sport ? (
            <p id={sportErrorId} role="alert" className="pzl-error">
              {fieldErrors.sport}
            </p>
          ) : null}
        </fieldset>
        {formatField}
        {comunasField}
        {/* Barra fija del artboard: el único botón azul de la vista. */}
        <div className="pzc-dock">
          <div className="pzc-dock__inner pzc-dock__inner--narrow">
            <button type="submit" disabled={busy} className="pzc-cta pzc-dock__primary">
              {busy ? submittingLabel : submitLabel}
            </button>
          </div>
        </div>
      </form>
    )
  }

  return (
    <>
      {generalError ? <Banner className="mb-4">{generalError}</Banner> : null}
      <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormField
          id="name"
          name="name"
          label="Nombre del equipo"
          type="text"
          value={name}
          onChange={setName}
          maxLength={TEAM_NAME_MAX_LENGTH}
          error={fieldErrors.name}
          disabled={busy}
        />
        <div className="space-y-1.5">
          <Label htmlFor="sport">Deporte</Label>
          <Select
            id="sport"
            name="sport"
            value={sport}
            onChange={(event) => setSport(event.target.value as Sport)}
            disabled={busy}
            aria-invalid={fieldErrors.sport ? true : undefined}
          >
            {SPORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          {fieldErrors.sport ? <FieldError>{fieldErrors.sport}</FieldError> : null}
        </div>
        {formatField}
        <FormField
          id="logoUrl"
          name="logoUrl"
          label="Logo del equipo (opcional)"
          type="text"
          value={logoUrl}
          onChange={setLogoUrl}
          placeholder="https://…"
          hint="URL http(s) de la imagen del logo. Puedes dejarlo vacío."
          error={fieldErrors.logoUrl}
          disabled={busy}
        />
        {comunasField}
        {onCancel ? (
          <div className="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:justify-end">
            <Button variant="quiet" onClick={onCancel} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? submittingLabel : submitLabel}
            </Button>
          </div>
        ) : (
          <Button type="submit" disabled={busy} size="lg" block>
            {busy ? submittingLabel : submitLabel}
          </Button>
        )}
      </form>
    </>
  )
}
