import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ComunaPicker } from '../components/ComunaPicker'
import { Spinner } from '../components/Spinner'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { COMUNAS_COUNT_ERROR, COMUNAS_MAX, sameComunaIds } from '../services/comunas'
import { getMe, updateMyComunas } from '../services/users'
import type { Me } from '../services/users'
import { errorMessage } from '../utils/errors'
import { toFieldErrors } from '../utils/validation'

type ProfileState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; me: Me }

const LOAD_ERROR = 'No pudimos cargar tu perfil. Intenta de nuevo en unos minutos.'
const SAVE_ERROR = 'No pudimos guardar tus comunas. Intenta de nuevo en unos minutos.'
export const NO_COMUNAS_NOTICE = 'Agrega tus comunas para recibir sugerencias de rivales'
export const SAVE_SUCCESS = 'Guardamos tus comunas'

/** Pantalla "Mi perfil" (SCRUM-48): nombre, email y comunas editables (PUT /users/me/comunas). */
export function Profile() {
  const { accessToken, updateUser } = useAuth()
  const logoutOn401 = useLogoutOn401()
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
    <main className="flex min-h-screen items-start justify-center bg-gray-50 p-4">
      <div className="w-full max-w-[480px]">
        <Link to={ROUTES.home} className="mb-4 inline-block text-sm font-medium text-indigo-600 hover:text-indigo-700">
          ← Inicio
        </Link>
        <div className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
          <h1 className="mb-6 text-2xl font-bold text-gray-900">Mi perfil</h1>

          {state.status === 'loading' ? <Spinner label="Cargando tu perfil" /> : null}

          {state.status === 'error' ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
            >
              <span>{state.message}</span>
              <button
                type="button"
                onClick={() => {
                  setState({ status: 'loading' })
                  setReloadKey((key) => key + 1)
                }}
                className="rounded-md border border-red-300 bg-white px-3 py-1 font-medium text-red-700 hover:bg-red-100"
              >
                Reintentar
              </button>
            </div>
          ) : null}

          {state.status === 'ready' ? (
            <>
              <dl className="mb-6 space-y-3 text-sm">
                <div>
                  <dt className="font-medium text-gray-500">Nombre</dt>
                  <dd className="break-words text-base text-gray-900">{state.me.nombre}</dd>
                </div>
                <div>
                  <dt className="font-medium text-gray-500">Email</dt>
                  <dd className="break-all text-base text-gray-900">{state.me.email}</dd>
                </div>
              </dl>

              {state.me.comunas.length === 0 ? (
                <p className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  {NO_COMUNAS_NOTICE}
                </p>
              ) : null}

              {saveError ? (
                <div
                  role="alert"
                  className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
                >
                  {saveError}
                </div>
              ) : null}

              <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-4">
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
                />
                <p role="status" className="min-h-5 text-sm font-medium text-indigo-700">
                  {success ? SAVE_SUCCESS : ''}
                </p>
                <button
                  type="submit"
                  disabled={!dirty || saving}
                  className="h-11 w-full rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {saving ? 'Guardando…' : 'Guardar'}
                </button>
              </form>
            </>
          ) : null}
        </div>
      </div>
    </main>
  )
}
