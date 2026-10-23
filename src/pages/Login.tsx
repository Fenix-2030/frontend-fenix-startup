import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FormField } from '../components/FormField'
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
    <main className="flex min-h-screen items-center justify-center bg-gray-50 p-4">
      <div className="w-full max-w-sm rounded-lg border border-gray-200 bg-white p-6 shadow-sm sm:max-w-md">
        <h1 className="mb-6 text-2xl font-bold text-gray-900">Iniciar sesión</h1>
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
          <button
            type="submit"
            disabled={submitting}
            className="h-11 w-full rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {submitting ? 'Ingresando…' : 'Ingresar'}
          </button>
        </form>
        <p className="mt-4 text-center text-sm text-gray-600">
          ¿No tienes cuenta?{' '}
          <Link to={ROUTES.register} className="font-medium text-indigo-600 hover:text-indigo-700">
            Regístrate
          </Link>
        </p>
      </div>
    </main>
  )
}
