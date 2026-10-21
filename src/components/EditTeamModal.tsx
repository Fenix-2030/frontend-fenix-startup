import { useState } from 'react'
import type { FormEvent } from 'react'
import { Modal } from './Modal'
import { FormField } from './FormField'
import { SPORT_OPTIONS } from '../constants/teams'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { updateTeam } from '../services/teams'
import type { Sport, TeamDetail } from '../services/teams'
import {
  TEAM_NAME_MAX_LENGTH,
  toFieldErrors,
  validateLogoUrl,
  validateTeamName,
} from '../utils/validation'

export interface EditTeamModalProps {
  accessToken: string
  team: TeamDetail
  onClose: () => void
  /** Se invoca con el TeamDetail de la respuesta 200 (el detalle se actualiza al instante). */
  onSaved: (detail: TeamDetail) => void
}

type FieldErrors = Partial<Record<'name' | 'sport' | 'logoUrl', string>>

const EDIT_FIELDS = ['name', 'sport', 'logoUrl'] as const

/** Modal del capitán: editar nombre/deporte/logo (PATCH parcial, contrato SCRUM-15). */
export function EditTeamModal({ accessToken, team, onClose, onSaved }: EditTeamModalProps) {
  const [name, setName] = useState(team.name)
  const [sport, setSport] = useState<Sport>(team.sport)
  const [logoUrl, setLogoUrl] = useState(team.logoUrl ?? '')
  const [busy, setBusy] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [generalError, setGeneralError] = useState<string | null>(null)
  const logoutOn401 = useLogoutOn401()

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
    if (clientErrors.name || clientErrors.logoUrl) {
      setFieldErrors(clientErrors)
      return
    }
    setFieldErrors({})

    setBusy(true)
    try {
      const detail = await updateTeam(accessToken, team.id, {
        name: name.trim(),
        sport,
        logoUrl: logoUrl.trim() === '' ? null : logoUrl.trim(),
      })
      onSaved(detail)
      onClose()
    } catch (error) {
      // AC-F9: 401 limpia la sesión y RequireAuth redirige al login.
      if (logoutOn401(error)) {
        return
      }
      if (error instanceof ApiError) {
        if (error.errors.length > 0) {
          setFieldErrors(toFieldErrors(error.errors, EDIT_FIELDS))
        } else {
          setGeneralError(error.message)
        }
      } else {
        setGeneralError('No pudimos guardar los cambios. Reintentá en unos minutos.')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Editar equipo" onClose={onClose}>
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
          hint="URL http(s) de la imagen del logo. Podés dejarlo vacío."
          error={fieldErrors.logoUrl}
          disabled={busy}
        />
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="h-11 rounded-md border border-gray-300 bg-white px-4 font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="h-11 rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {busy ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
