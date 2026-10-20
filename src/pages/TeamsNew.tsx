import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { FormField } from '../components/FormField'
import { SPORT_OPTIONS } from '../constants/teams'
import { teamDetailPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { createTeam } from '../services/teams'
import type { Sport } from '../services/teams'
import {
  TEAM_NAME_MAX_LENGTH,
  toFieldErrors,
  validateLogoUrl,
  validateTeamName,
} from '../utils/validation'

type FieldErrors = Partial<Record<'name' | 'sport' | 'logoUrl', string>>

const CREATE_FIELDS = ['name', 'sport', 'logoUrl'] as const

function focusFirstFieldError(errors: FieldErrors): void {
  const first = CREATE_FIELDS.find((field) => errors[field])
  if (first) {
    document.getElementById(first)?.focus()
  }
}

/** Pantalla 2: "Crear equipo" — nombre · deporte · logo opcional. */
export function TeamsNew() {
  const { accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [sport, setSport] = useState<Sport>('futbol')
  const [logoUrl, setLogoUrl] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [generalError, setGeneralError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || accessToken === null) {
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
    if (clientErrors.name || clientErrors.logoUrl) {
      setFieldErrors(clientErrors)
      focusFirstFieldError(clientErrors)
      return
    }
    setFieldErrors({})

    setSubmitting(true)
    try {
      const team = await createTeam(accessToken, {
        name: name.trim(),
        sport,
        logoUrl: logoUrl.trim() === '' ? null : logoUrl.trim(),
      })
      navigate(teamDetailPath(team.id), { replace: true })
    } catch (error) {
      if (logoutOn401(error)) {
        return
      }
      if (error instanceof ApiError) {
        if (error.errors.length > 0) {
          const apiErrors = toFieldErrors(error.errors, CREATE_FIELDS)
          setFieldErrors(apiErrors)
          focusFirstFieldError(apiErrors)
        } else {
          setGeneralError(error.message)
        }
      } else {
        setGeneralError('No pudimos crear el equipo. Reintentá en unos minutos.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="flex min-h-screen items-start justify-center bg-gray-50 p-4">
      <div className="w-full max-w-[480px] rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <h1 className="mb-6 text-2xl font-bold text-gray-900">Crear equipo</h1>
        {generalError ? (
          <div
            role="alert"
            className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
          >
            {generalError}
          </div>
        ) : null}
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <FormField
            id="name"
            name="name"
            label="Nombre del equipo"
            type="text"
            value={name}
            onChange={setName}
            maxLength={TEAM_NAME_MAX_LENGTH}
            error={fieldErrors.name}
            disabled={submitting}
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
              disabled={submitting}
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
            hint="URL http(s) de la imagen del logo. Podés dejarlo vacío."
            error={fieldErrors.logoUrl}
            disabled={submitting}
          />
          <button
            type="submit"
            disabled={submitting}
            className="h-11 w-full rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {submitting ? 'Creando…' : 'Crear equipo'}
          </button>
        </form>
      </div>
    </main>
  )
}
