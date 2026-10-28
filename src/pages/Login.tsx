import { trackAuth } from '../analytics/events'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FormField } from '../components/FormField'
import { GoogleSignIn } from '../components/GoogleSignIn'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { CourtHeader, Page } from '../components/ui/CourtHeader'
import { CARD_CLASS } from '../components/ui/styles'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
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
      navigate(ROUTES.home, { replace: true })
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
    <Page width="auth" overlap header={<CourtHeader width="auth" overlap subtitle="Equipos, canchas y partidos amistosos." />}>
      <div className={`mx-auto w-full max-w-sm p-6 sm:max-w-md sm:p-8 ${CARD_CLASS}`}>
        <h1 className="mb-6 text-t2 titulo">Iniciar sesión</h1>
        <GoogleSignIn mode="signin" />
        {generalError ? <Banner className="mb-4">{generalError}</Banner> : null}
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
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
          />
          <Button type="submit" disabled={submitting} size="lg" block>
            {submitting ? 'Ingresando…' : 'Ingresar'}
          </Button>
        </form>
        <p className="mt-5 text-center text-base text-tiza">
          ¿No tienes cuenta?{' '}
          <Link to={ROUTES.register} className="font-bold text-cancha underline decoration-2 underline-offset-4 hover:text-cancha-oscuro">
            Regístrate
          </Link>
        </p>
      </div>
    </Page>
  )
}
