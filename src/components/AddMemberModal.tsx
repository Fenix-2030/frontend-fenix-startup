import { useState } from 'react'
import type { FormEvent } from 'react'
import { Modal } from './Modal'
import { Banner } from './ui/Banner'
import { Button } from './ui/Button'
import { FieldError, Hint, Label } from './ui/Field'
import { INPUT_CLASS } from './ui/styles'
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
      {generalError ? <Banner className="mb-4">{generalError}</Banner> : null}
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="memberEmail">Email del jugador</Label>
          <input
            id="memberEmail"
            name="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={busy}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? 'memberEmailError' : undefined}
            className={INPUT_CLASS}
          />
          {fieldError ? (
            <FieldError id="memberEmailError">{fieldError}</FieldError>
          ) : (
            <Hint>Debe ser un usuario ya registrado en Fénix.</Hint>
          )}
        </div>
        <div className="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:justify-end">
          <Button variant="quiet" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Agregando…' : 'Agregar'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
