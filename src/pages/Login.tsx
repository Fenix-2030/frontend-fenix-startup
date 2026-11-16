import { trackAuth } from '../analytics/events'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FormField } from '../components/FormField'
import { GoogleSignIn } from '../components/GoogleSignIn'
import { SEO_LOGIN } from '../constants/seo'
import { usePageMeta } from '../hooks/usePageMeta'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { AuthGeneralError, AuthLayout } from '../features/auth/AuthLayout'
import { postAuthPath } from '../features/invitacion/pendingInvite'
import { ApiError } from '../services/api'
import { normalizeEmail, toFieldErrors, validateEmail, validatePassword } from '../utils/validation'
import { errorMessage } from '../utils/errors'

type FieldErrors = Partial<Record<'email' | 'password', string>>

const LOGIN_FIELDS = ['email', 'password'] as const
const LOGIN_FALLBACK_ERROR = 'No pudimos iniciar sesión. Intenta de nuevo en unos minutos.'

function focusFirstFieldError(errors: FieldErrors): void {
  const first = LOGIN_FIELDS.find((field) => errors[field])
  if (first) {
    document.getElementById(first)?.focus()
  }
}

export function Login() {
  usePageMeta({ ...SEO_LOGIN })
  const { login } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [generalError, setGeneralError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) {
      return
    }
    setGeneralError(null)

    const clientErrors: FieldErrors = {}
    const emailError = validateEmail(email)
    if (emailError) {
      clientErrors.email = emailError
    }
    const passwordError = validatePassword(password)
    if (passwordError) {
      clientErrors.password = passwordError
    }
    if (clientErrors.email || clientErrors.password) {
      setFieldErrors(clientErrors)
      focusFirstFieldError(clientErrors)
      return
    }
    setFieldErrors({})

    setSubmitting(true)
    try {
      await login(normalizeEmail(email), password)
      trackAuth('email', false)
      // SCRUM-194: con una invitación pendiente se vuelve a `/i/:token`; si no, al muro.
      navigate(postAuthPath(), { replace: true })
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401 || error.status === 429) {
          // 401: mensaje único del BE (anti enumeración). 429: rate limit.
          setGeneralError(error.message)
        } else if (error.errors.length > 0) {
          const apiErrors = toFieldErrors(error.errors, LOGIN_FIELDS)
          setFieldErrors(apiErrors)
          focusFirstFieldError(apiErrors)
        } else {
          setGeneralError(errorMessage(error, LOGIN_FALLBACK_ERROR))
        }
      } else {
        setGeneralError(errorMessage(error, LOGIN_FALLBACK_ERROR))
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      title="Iniciar sesión"
      footer={
        <>
          ¿No tienes cuenta?{' '}
          <Link to={ROUTES.register} className="pzl-link">
            Regístrate
          </Link>
        </>
      }
    >
      <GoogleSignIn mode="signin" />
      <AuthGeneralError message={generalError} />
      <form onSubmit={handleSubmit} noValidate className="pzl-panel">
        <FormField
          id="email"
          name="email"
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          autoComplete="email"
          error={fieldErrors.email}
          disabled={submitting}
          variant="pizarra"
        />
        <FormField
          id="password"
          name="password"
          label="Contraseña"
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          error={fieldErrors.password}
          disabled={submitting}
          variant="pizarra"
        />
        <button type="submit" disabled={submitting} className="pzc-cta pza-submit">
          {submitting ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>
    </AuthLayout>
  )
}
