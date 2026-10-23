import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ComunaPicker } from './ComunaPicker'
import { FormField } from './FormField'
import { SPORT_OPTIONS } from '../constants/teams'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { COMUNAS_COUNT_ERROR, COMUNAS_MAX } from '../services/comunas'
import type { Comuna } from '../services/comunas'
import type { Sport } from '../services/teams'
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
}

export interface TeamFormProps {
  initialValues: { name: string; sport: Sport; logoUrl: string; comunaIds: string[] }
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
}

type FieldName = 'name' | 'sport' | 'logoUrl' | 'comunaIds'
type FieldErrors = Partial<Record<FieldName, string>>

const FORM_FIELDS = ['name', 'sport', 'logoUrl', 'comunaIds'] as const

const SUBMIT_CLASS =
  'h-11 rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60'

/**
 * Formulario compartido de equipo (crear/editar): nombre · deporte · logo · comunas.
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
}: TeamFormProps) {
  const logoutOn401 = useLogoutOn401()
  const [name, setName] = useState(initialValues.name)
  const [sport, setSport] = useState<Sport>(initialValues.sport)
  const [logoUrl, setLogoUrl] = useState(initialValues.logoUrl)
  const [comunaIds, setComunaIds] = useState<string[]>(initialValues.comunaIds)
  const [busy, setBusy] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [generalError, setGeneralError] = useState<string | null>(null)
  // Cada pedido de foco es un objeto nuevo: el efecto corre DESPUÉS del render
  // (con los campos ya habilitados; un input disabled no puede recibir foco).
  const [focusRequest, setFocusRequest] = useState<{ field: FieldName } | null>(null)
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (focusRequest) {
      formRef.current?.querySelector<HTMLElement>(`#${focusRequest.field}`)?.focus()
    }
  }, [focusRequest])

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
    const logoError = validateLogoUrl(logoUrl)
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
      })
    } catch (error) {
      // 401: limpia la sesión y RequireAuth redirige al login.
      if (logoutOn401(error)) {
        return
      }
      if (error instanceof ApiError) {
        if (error.errors.length > 0) {
          showErrors(toFieldErrors(error.errors, FORM_FIELDS))
        } else {
          setGeneralError(errorMessage(error, fallbackError))
        }
      } else {
        setGeneralError(errorMessage(error, fallbackError))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {generalError ? (
        <div
          role="alert"
          className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
        >
          {generalError}
        </div>
      ) : null}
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
        <div className="space-y-1">
          <label htmlFor="sport" className="block text-sm font-medium text-gray-700">
            Deporte
          </label>
          <select
            id="sport"
            name="sport"
            value={sport}
            onChange={(event) => setSport(event.target.value as Sport)}
            disabled={busy}
            aria-invalid={fieldErrors.sport ? true : undefined}
            className="h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-base text-gray-900 focus:border-indigo-600 focus:outline-2 focus:outline-indigo-600 disabled:bg-gray-100"
          >
            {SPORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {fieldErrors.sport ? (
            <p role="alert" className="text-sm text-red-600">
              {fieldErrors.sport}
            </p>
          ) : null}
        </div>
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
        <ComunaPicker
          id="comunaIds"
          label="Comunas del equipo"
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
        />
        {onCancel ? (
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="h-11 rounded-md border border-gray-300 bg-white px-4 font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
            >
              Cancelar
            </button>
            <button type="submit" disabled={busy} className={SUBMIT_CLASS}>
              {busy ? submittingLabel : submitLabel}
            </button>
          </div>
        ) : (
          <button type="submit" disabled={busy} className={`w-full ${SUBMIT_CLASS}`}>
            {busy ? submittingLabel : submitLabel}
          </button>
        )}
      </form>
    </>
  )
}
