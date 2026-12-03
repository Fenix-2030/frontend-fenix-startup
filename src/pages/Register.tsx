import { trackAuth } from '../analytics/events'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ComunaPicker } from '../components/ComunaPicker'
import { FormField } from '../components/FormField'
import { GoogleSignIn } from '../components/GoogleSignIn'
import { SEO_REGISTER } from '../constants/seo'
import { usePageMeta } from '../hooks/usePageMeta'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { AuthGeneralError, AuthLayout } from '../features/auth/AuthLayout'
import { postAuthPath } from '../features/invitacion/pendingInvite'
import { ApiError } from '../services/api'
import { COMUNAS_COUNT_ERROR, COMUNAS_MAX } from '../services/comunas'
import { normalizeEmail, toFieldErrors, validateEmail, validateName, validatePassword } from '../utils/validation'
import { errorMessage } from '../utils/errors'

type FieldErrors = Partial<Record<'nombre' | 'email' | 'password' | 'confirmPassword' | 'comunaIds', string>>

const REGISTER_FIELDS = ['nombre', 'email', 'password', 'confirmPassword', 'comunaIds'] as const
const REGISTER_FALLBACK_ERROR = 'No pudimos crear tu cuenta. Intenta de nuevo en unos minutos.'

function firstFieldError(errors: FieldErrors): (typeof REGISTER_FIELDS)[number] | undefined {
  return REGISTER_FIELDS.find((field) => errors[field])
}

export function Register() {
  usePageMeta({ ...SEO_REGISTER })
  const { register } = useAuth()
  const navigate = useNavigate()
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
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

  function updatePassword(value: string): void {
    setPassword(value)
    if (fieldErrors.confirmPassword && value === confirmPassword) {
      setFieldErrors((current) => ({ ...current, confirmPassword: undefined }))
    }
  }

  function updateConfirmPassword(value: string): void {
    setConfirmPassword(value)
    if (fieldErrors.confirmPassword && value === password) {
      setFieldErrors((current) => ({ ...current, confirmPassword: undefined }))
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
    if (!confirmPassword) {
      clientErrors.confirmPassword = 'Confirma tu contraseña'
    } else if (confirmPassword !== password) {
      clientErrors.confirmPassword = 'Las contraseñas no coinciden'
    }
    if (comunaIds.length < 1 || comunaIds.length > COMUNAS_MAX) {
      clientErrors.comunaIds = COMUNAS_COUNT_ERROR
    }
    if (
      clientErrors.nombre ||
      clientErrors.email ||
      clientErrors.password ||
      clientErrors.confirmPassword ||
      clientErrors.comunaIds
    ) {
      setFieldErrors(clientErrors)
      requestFocus(clientErrors)
      return
    }
    setFieldErrors({})

    setSubmitting(true)
    try {
      await register({ email: normalizeEmail(email), password, nombre: nombre.trim(), comunaIds })
      trackAuth('email', true)
      // SCRUM-194: con una invitación pendiente se vuelve a `/i/:token`; si no, al muro.
      navigate(postAuthPath(), { replace: true })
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
    <AuthLayout
      title="Crear cuenta"
      footer={
        <>
          ¿Ya tienes cuenta?{' '}
          <Link to={ROUTES.login} className="pzl-link">
            Inicia sesión
          </Link>
        </>
      }
    >
      <GoogleSignIn mode="signup" />
      <AuthGeneralError message={generalError} />
      <form onSubmit={handleSubmit} noValidate className="pzl-panel">
        <FormField
          id="nombre"
          name="nombre"
          label="Nombre"
          value={nombre}
          onChange={setNombre}
          autoComplete="name"
          error={fieldErrors.nombre}
          disabled={submitting}
          variant="pizarra"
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
          variant="pizarra"
        />
        <FormField
          id="password"
          name="password"
          label="Contraseña"
          type="password"
          value={password}
          onChange={updatePassword}
          autoComplete="new-password"
          hint="Mínimo 8 caracteres"
          error={fieldErrors.password}
          disabled={submitting}
          showPasswordToggle
          variant="pizarra"
        />
        <FormField
          id="confirmPassword"
          name="confirmPassword"
          label="Confirmar contraseña"
          type="password"
          value={confirmPassword}
          onChange={updateConfirmPassword}
          autoComplete="new-password"
          error={fieldErrors.confirmPassword}
          disabled={submitting}
          showPasswordToggle
          passwordToggleLabel="contraseña de confirmación"
          variant="pizarra"
        />
        {/* SCRUM-136 · ComunaPicker en variante Pizarra (Combobox de Base UI): sin la tarjeta hueso. */}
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
          variant="pizarra"
        />
        <button type="submit" disabled={submitting} className="pzc-cta pza-submit">
          {submitting ? 'Creando cuenta…' : 'Crear cuenta'}
        </button>
      </form>
    </AuthLayout>
  )
}
