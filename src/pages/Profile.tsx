import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ComunaPicker } from '../components/ComunaPicker'
import { Spinner } from '../components/Spinner'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { CourtHeader, Page } from '../components/ui/CourtHeader'
import { CARD_CLASS } from '../components/ui/styles'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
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
    <Page
      width="form"
      overlap
      header={<CourtHeader width="form" overlap back={{ to: ROUTES.home, label: 'Inicio' }} title="Mi perfil" />}
    >
      <div className={`p-5 sm:p-6 ${CARD_CLASS}`}>
        {state.status === 'loading' ? <Spinner label="Cargando tu perfil" /> : null}

        {state.status === 'error' ? (
          <Banner
            onRetry={() => {
              setState({ status: 'loading' })
              setReloadKey((key) => key + 1)
            }}
          >
            {state.message}
          </Banner>
        ) : null}

        {state.status === 'ready' ? (
          <>
            <dl className="mb-6 divide-y-2 divide-losa">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pb-3">
                <dt className="text-base text-tiza">Nombre</dt>
                <dd className="min-w-0 text-base font-bold break-words">{state.me.nombre}</dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pt-3">
                <dt className="text-base text-tiza">Email</dt>
                <dd className="min-w-0 text-base font-bold break-all">{state.me.email}</dd>
              </div>
            </dl>

            {state.me.comunas.length === 0 ? (
              <Banner tone="warning" role={null} className="mb-4">
                {NO_COMUNAS_NOTICE}
              </Banner>
            ) : null}

            {saveError ? <Banner className="mb-4">{saveError}</Banner> : null}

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
              <p role="status" className="min-h-6 text-base font-bold text-pasto">
                {success ? SAVE_SUCCESS : ''}
              </p>
              <Button type="submit" disabled={!dirty || saving} size="lg" block>
                {saving ? 'Guardando…' : 'Guardar'}
              </Button>
            </form>
          </>
        ) : null}
      </div>
      <div className="mt-4 flex justify-center">
        <CookieSettingsButton />
      </div>
    </Page>
  )
}
