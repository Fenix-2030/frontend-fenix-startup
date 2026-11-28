import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/desafios/lanzar.css'
import '../features/perfil/perfil.css'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ComunaPicker } from '../components/ComunaPicker'
import { LoadingSkeleton } from '../components/LoadingSkeleton'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useMotionMode } from '../features/canchas/useMotionMode'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { COMUNAS_COUNT_ERROR, COMUNAS_MAX, sameComunaIds } from '../services/comunas'
import { CookieSettingsButton } from '../analytics/ConsentBanner'
import { getMe, updateMyComunas } from '../services/users'
import type { Me } from '../services/users'
import { errorMessage } from '../utils/errors'
import { toFieldErrors } from '../utils/validation'

type ProfileState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; me: Me }

const HEADING_ID = 'profile-heading'
const LOAD_ERROR = 'No pudimos cargar tu perfil. Intenta de nuevo en unos minutos.'
const SAVE_ERROR = 'No pudimos guardar tus comunas. Intenta de nuevo en unos minutos.'
export const NO_COMUNAS_NOTICE = 'Agrega tus comunas para recibir sugerencias de rivales'
export const SAVE_SUCCESS = 'Guardamos tus comunas'

/** Pantalla "Mi perfil" (SCRUM-48): nombre, email y comunas editables (PUT /users/me/comunas). */
export function Profile() {
  const { accessToken, updateUser } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const mode = useMotionMode()
  const [state, setState] = useState<ProfileState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [comunaIds, setComunaIds] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [focusRequest, setFocusRequest] = useState<object | null>(null)
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (accessToken === null) {
      return undefined
    }
    const controller = new AbortController()
    getMe(accessToken, controller.signal)
      .then((me) => {
        if (controller.signal.aborted) {
          return
        }
        setState({ status: 'ready', me })
        setComunaIds(me.comunas.map((comuna) => comuna.id))
        updateUser(me)
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) {
          return
        }
        setState({ status: 'error', message: errorMessage(error, LOAD_ERROR) })
      })
    return () => controller.abort()
  }, [accessToken, logoutOn401, updateUser, reloadKey])

  // Foco al selector tras un error de validación (cliente o BE), después del render.
  useEffect(() => {
    if (focusRequest) {
      formRef.current?.querySelector<HTMLElement>('#comunaIds')?.focus()
    }
  }, [focusRequest])

  if (accessToken === null) {
    return null // RequireAuth redirige; defensivo.
  }
  const token = accessToken

  const savedIds = state.status === 'ready' ? state.me.comunas.map((comuna) => comuna.id) : []
  const dirty = state.status === 'ready' && !sameComunaIds(savedIds, comunaIds)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || !dirty) {
      return
    }
    setSaveError(null)
    setSuccess(false)
    if (comunaIds.length < 1 || comunaIds.length > COMUNAS_MAX) {
      setFieldError(COMUNAS_COUNT_ERROR)
      setFocusRequest({})
      return
    }
    setFieldError(null)
    setSaving(true)
    try {
      const me = await updateMyComunas(token, comunaIds)
      setState({ status: 'ready', me })
      setComunaIds(me.comunas.map((comuna) => comuna.id))
      updateUser(me)
      setSuccess(true)
    } catch (error) {
      if (logoutOn401(error)) {
        return
      }
      const apiErrors = error instanceof ApiError ? toFieldErrors(error.errors, ['comunaIds']) : {}
      if (apiErrors.comunaIds) {
        setFieldError(apiErrors.comunaIds)
        setFocusRequest({})
      } else {
        setSaveError(errorMessage(error, SAVE_ERROR))
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="pz-app pzc pzl" data-mode={mode}>
      <section className="pzc-detail pzp-col" aria-labelledby={HEADING_ID}>
        <Link to={ROUTES.home} className="pzc-back">
          <span aria-hidden="true">←</span> Inicio
        </Link>
        <div className="pzp-head">
          <p className="pzc-eyebrow pzc-detail__eyebrow">Fénix</p>
          <h1 id={HEADING_ID} className="pzl-title">
            Mi perfil
          </h1>
        </div>

        {state.status === 'loading' ? <LoadingSkeleton label="Cargando tu perfil" layout="profile" /> : null}

        {state.status === 'error' ? (
          <div role="alert" className="pzl-alert">
            <p className="pzl-alert__text">{state.message}</p>
            <button
              type="button"
              className="pzl-alert__action"
              onClick={() => {
                setState({ status: 'loading' })
                setReloadKey((key) => key + 1)
              }}
            >
              Reintentar
            </button>
          </div>
        ) : null}

        {state.status === 'ready' ? (
          <div className="pzl-panel">
            <dl className="pzp-data">
              <div className="pzp-data__row">
                <dt>Nombre</dt>
                <dd>{state.me.nombre}</dd>
              </div>
              <div className="pzp-data__row">
                <dt>Email</dt>
                <dd>{state.me.email}</dd>
              </div>
            </dl>

            {state.me.comunas.length === 0 ? <p className="pzp-notice">{NO_COMUNAS_NOTICE}</p> : null}

            {saveError ? (
              <div role="alert" className="pzl-alert">
                <p className="pzl-alert__text">{saveError}</p>
              </div>
            ) : null}

            <form ref={formRef} onSubmit={handleSubmit} noValidate className="pzl-panel">
              {/* SCRUM-136 · ComunaPicker en variante Pizarra (Combobox de Base UI): sin la tarjeta hueso. */}
              <ComunaPicker
                id="comunaIds"
                label="Comunas donde juegas"
                value={comunaIds}
                onChange={(ids) => {
                  setComunaIds(ids)
                  setSuccess(false)
                  setFieldError(null)
                }}
                knownComunas={state.me.comunas}
                hint="Elige hasta 5. Las usamos para sugerirte rivales cerca."
                error={fieldError ?? undefined}
                disabled={saving}
                variant="pizarra"
              />
              <p role="status" className="pzp-success">
                {success ? SAVE_SUCCESS : ''}
              </p>
              <button type="submit" disabled={!dirty || saving} className="pzc-cta pzp-submit">
                {saving ? 'Guardando…' : 'Guardar'}
              </button>
            </form>
          </div>
        ) : null}

        {/*
          SCRUM-225 · Acceso a "¿Cuándo puedes jugar?". Es un enlace fijo: el perfil no consulta la
          disponibilidad, así que una falla de ese endpoint no lo afecta. No se pinta durante la
          carga para que no salte de lugar cuando llegan los datos (CLS); con error sí queda.
        */}
        {state.status === 'loading' ? null : (
          <Link to={ROUTES.availability} className="pzp-link">
            <span className="pzp-link__body">
              <span className="pzp-link__title">Mi disponibilidad</span>
              <span className="pzp-link__text">Marca cuándo puedes jugar. Solo la ven tus equipos.</span>
            </span>
            <svg
              aria-hidden="true"
              className="pzp-link__icon"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        )}

        <div className="pzp-cookies">
          <CookieSettingsButton variant="pizarra" />
        </div>
      </section>
    </main>
  )
}
