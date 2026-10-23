import { useState } from 'react'
import type { FormEvent } from 'react'
import { Modal } from './Modal'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { addMember } from '../services/teams'
import { normalizeEmail, validateEmail } from '../utils/validation'
import { errorMessage } from '../utils/errors'

const ADD_MEMBER_FALLBACK_ERROR = 'No pudimos agregar al jugador. Intenta de nuevo en unos minutos.'

export interface AddMemberModalProps {
  accessToken: string
  teamId: string
  onClose: () => void
  /** Se invoca tras un 201 exitoso para que la pantalla refeteche el detalle. */
  onAdded: () => void
}

/** Modal del capitán: "Agregar jugador" por email (usuario YA registrado). */
export function AddMemberModal({ accessToken, teamId, onClose, onAdded }: AddMemberModalProps) {
  const [email, setEmail] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [generalError, setGeneralError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const logoutOn401 = useLogoutOn401()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) {
      return
    }
    setGeneralError(null)

    const emailError = validateEmail(email)
    if (emailError) {
      setFieldError(emailError)
      document.getElementById('memberEmail')?.focus()
      return
    }
    setFieldError(null)

    setBusy(true)
    try {
      await addMember(accessToken, teamId, normalizeEmail(email))
      onAdded()
      onClose()
    } catch (error) {
      // AC-F9: 401 limpia la sesión y RequireAuth redirige al login.
      if (logoutOn401(error)) {
        return
      }
      if (error instanceof ApiError) {
        if (error.errors.length > 0) {
          const first = error.errors.find((item) => item.field === 'email')
          if (first) {
            setFieldError(first.message)
          } else {
            setGeneralError(errorMessage(error, ADD_MEMBER_FALLBACK_ERROR))
          }
        } else {
          setGeneralError(errorMessage(error, ADD_MEMBER_FALLBACK_ERROR))
        }
      } else {
        setGeneralError(errorMessage(error, ADD_MEMBER_FALLBACK_ERROR))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Agregar jugador" onClose={onClose}>
      {generalError ? (
        <div
          role="alert"
          className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
        >
          {generalError}
        </div>
      ) : null}
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1">
          <label htmlFor="memberEmail" className="block text-sm font-medium text-gray-700">
            Email del jugador
          </label>
          <input
            id="memberEmail"
            name="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={busy}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? 'memberEmailError' : undefined}
            className="h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-base text-gray-900 placeholder:text-gray-400 focus:border-indigo-600 focus:outline-2 focus:outline-indigo-600 disabled:bg-gray-100"
          />
          {fieldError ? (
            <p id="memberEmailError" role="alert" className="text-sm text-red-600">
              {fieldError}
            </p>
          ) : (
            <p className="text-sm text-gray-500">Debe ser un usuario ya registrado en Fénix.</p>
          )}
        </div>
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
            {busy ? 'Agregando…' : 'Agregar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
