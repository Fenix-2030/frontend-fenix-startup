import { trackAuth } from '../analytics/events'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ComunaPicker } from '../components/ComunaPicker'
import { FormField } from '../components/FormField'
import { GoogleSignIn } from '../components/GoogleSignIn'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { CourtHeader, Page } from '../components/ui/CourtHeader'
import { CARD_CLASS } from '../components/ui/styles'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { ApiError } from '../services/api'
import { COMUNAS_COUNT_ERROR, COMUNAS_MAX } from '../services/comunas'
import { normalizeEmail, toFieldErrors, validateEmail, validateName, validatePassword } from '../utils/validation'
import { errorMessage } from '../utils/errors'

type FieldErrors = Partial<Record<'nombre' | 'email' | 'password' | 'comunaIds', string>>

const REGISTER_FIELDS = ['nombre', 'email', 'password', 'comunaIds'] as const
const REGISTER_FALLBACK_ERROR = 'No pudimos crear tu cuenta. Intenta de nuevo en unos minutos.'

function firstFieldError(errors: FieldErrors): (typeof REGISTER_FIELDS)[number] | undefined {
  return REGISTER_FIELDS.find((field) => errors[field])
}

export function Register() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [comunaIds, setComunaIds] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [generalError, setGeneralError] = useState<string | null>(null)
  // Pedido de foco: el efecto corre DESPUÉS del render, con los inputs ya rehabilitados
  // (tras un 400/409 del BE seguían `disabled` al momento del catch y focus() no hacía nada).
  const [focusRequest, setFocusRequest] = useState<{ field: string } | null>(null)

  useEffect(() => {
    if (focusRequest) {
      document.getElementById(focusRequest.field)?.focus()
    }
  }, [focusRequest])

  function requestFocus(errors: FieldErrors): void {
    const first = firstFieldError(errors)
    if (first) {
      setFocusRequest({ field: first })
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) {
      return
    }
    setGeneralError(null)

    const clientErrors: FieldErrors = {}
    const nameError = validateName(nombre)
    if (nameError) {
      clientErrors.nombre = nameError
    }
    const emailError = validateEmail(email)
    if (emailError) {
      clientErrors.email = emailError
    }
    const passwordError = validatePassword(password)
    if (passwordError) {
      clientErrors.password = passwordError
    }
    if (comunaIds.length < 1 || comunaIds.length > COMUNAS_MAX) {
      clientErrors.comunaIds = COMUNAS_COUNT_ERROR
    }
    if (clientErrors.nombre || clientErrors.email || clientErrors.password || clientErrors.comunaIds) {
      setFieldErrors(clientErrors)
      requestFocus(clientErrors)
      return
    }
    setFieldErrors({})

    setSubmitting(true)
    try {
      await register({ email: normalizeEmail(email), password, nombre: nombre.trim(), comunaIds })
      trackAuth('email', true)
      navigate(ROUTES.home, { replace: true })
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 409) {
          // Email duplicado: el mensaje del BE se muestra en el campo email.
          setFieldErrors({ email: error.message })
          requestFocus({ email: error.message })
        } else if (error.status === 429) {
          setGeneralError(error.message)
        } else if (error.errors.length > 0) {
          const apiErrors = toFieldErrors(error.errors, REGISTER_FIELDS)
          setFieldErrors(apiErrors)
          requestFocus(apiErrors)
        } else {
          setGeneralError(errorMessage(error, REGISTER_FALLBACK_ERROR))
        }
      } else {
        setGeneralError(errorMessage(error, REGISTER_FALLBACK_ERROR))
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Page width="auth" overlap header={<CourtHeader width="auth" overlap subtitle="Equipos, canchas y partidos amistosos." />}>
      <div className={`mx-auto w-full max-w-sm p-6 sm:max-w-md sm:p-8 ${CARD_CLASS}`}>
        <h1 className="mb-6 text-t2 titulo">Crear cuenta</h1>
        <GoogleSignIn mode="signup" />
        {generalError ? <Banner className="mb-4">{generalError}</Banner> : null}
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <FormField
            id="nombre"
            name="nombre"
            label="Nombre"
            value={nombre}
            onChange={setNombre}
            autoComplete="name"
            error={fieldErrors.nombre}
            disabled={submitting}
          />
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
            autoComplete="new-password"
            hint="Mínimo 8 caracteres"
            error={fieldErrors.password}
            disabled={submitting}
          />
          <ComunaPicker
            id="comunaIds"
            label="Comunas donde juegas"
            value={comunaIds}
            onChange={(ids) => {
              setComunaIds(ids)
              if (fieldErrors.comunaIds && ids.length > 0) {
                setFieldErrors((current) => ({ ...current, comunaIds: undefined }))
              }
            }}
            hint="Elige hasta 5. Las usamos para sugerirte rivales cerca."
            error={fieldErrors.comunaIds}
            disabled={submitting}
          />
          <Button type="submit" disabled={submitting} size="lg" block>
            {submitting ? 'Creando cuenta…' : 'Crear cuenta'}
          </Button>
        </form>
        <p className="mt-5 text-center text-base text-tiza">
          ¿Ya tienes cuenta?{' '}
          <Link to={ROUTES.login} className="font-bold text-cancha underline decoration-2 underline-offset-4 hover:text-cancha-oscuro">
            Inicia sesión
          </Link>
        </p>
      </div>
    </Page>
  )
}
