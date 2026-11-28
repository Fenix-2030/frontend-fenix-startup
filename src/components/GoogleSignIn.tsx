import { trackAuth } from '../analytics/events'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { postAuthPath } from '../features/invitacion/pendingInvite'
import { useAuth } from '../context/auth-context'
import { errorMessage } from '../utils/errors'
import { loadGoogleScript } from './googleScript'

const GOOGLE_FALLBACK_ERROR = 'No pudimos entrar con Google. Intenta de nuevo o usa tu email.'
const SCRIPT_ERROR = 'No pudimos cargar Google. Revisa tu conexión y vuelve a intentarlo, o continúa con tu email.'

export type GoogleSignInMode = 'signin' | 'signup'
type GoogleLoadState = 'loading' | 'ready' | 'error'

interface GoogleSignInProps {
  mode: GoogleSignInMode
  /** Se llama después de entrar, antes de navegar (p. ej. para medir el evento). */
  onSuccess?: (result: { isNewUser: boolean }) => void
}

/**
 * SCRUM-14 · Botón oficial "Continuar con Google" (Google Identity Services)
 * + separador "o con tu email". No se muestra si falta VITE_GOOGLE_CLIENT_ID.
 */
export function GoogleSignIn(props: GoogleSignInProps) {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()
  if (!clientId) return null
  return <GoogleSignInButton clientId={clientId} {...props} />
}

function GoogleSignInButton({ clientId, mode, onSuccess }: GoogleSignInProps & { clientId: string }) {
  const { loginWithGoogle } = useAuth()
  const navigate = useNavigate()
  const containerRef = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [loadState, setLoadState] = useState<GoogleLoadState>('loading')
  const [loadAttempt, setLoadAttempt] = useState(0)

  const handleCredential = useCallback(
    async (response: GoogleCredentialResponse) => {
      setError(null)
      setBusy(true)
      try {
        const result = await loginWithGoogle(response.credential)
        trackAuth('google', result.isNewUser)
        onSuccess?.(result)
        // SCRUM-194: con una invitación pendiente se vuelve a `/i/:token`; si no, al muro.
        navigate(postAuthPath(), { replace: true })
      } catch (err) {
        setError(errorMessage(err, GOOGLE_FALLBACK_ERROR))
        setBusy(false)
      }
    },
    [loginWithGoogle, navigate, onSuccess],
  )

  // El callback de Google se registra una vez; siempre llama a la versión vigente.
  const handlerRef = useRef(handleCredential)
  useEffect(() => {
    handlerRef.current = handleCredential
  }, [handleCredential])

  useEffect(() => {
    let cancelled = false
    loadGoogleScript()
      .then(() => {
        if (cancelled) return
        const container = containerRef.current
        const gsi = window.google?.accounts?.id
        if (!container || !gsi) {
          throw new Error('Google Identity Services no está disponible')
        }

        container.replaceChildren()
        gsi.initialize({
          client_id: clientId,
          callback: (response) => {
            void handlerRef.current(response)
          },
          context: mode,
          ux_mode: 'popup',
          use_fedcm_for_button: true,
        })
        gsi.renderButton(container, {
          type: 'standard',
          theme: 'filled_blue',
          size: 'large',
          shape: 'rectangular',
          logo_alignment: 'left',
          text: mode === 'signup' ? 'signup_with' : 'continue_with',
          // Google acepta 200..400 px: se ajusta al ancho de la tarjeta.
          width: Math.max(200, Math.min(400, Math.floor(container.getBoundingClientRect().width) || 320)),
          locale: 'es',
        })
        setError(null)
        setLoadState('ready')
      })
      .catch(() => {
        if (!cancelled) {
          setError(SCRIPT_ERROR)
          setLoadState('error')
        }
      })
    return () => {
      cancelled = true
    }
  }, [clientId, mode, loadAttempt])

  function retryGoogleLoad() {
    setError(null)
    setLoadState('loading')
    setLoadAttempt((attempt) => attempt + 1)
  }

  return (
    <div className="pza-google">
      {error ? (
        <div role="alert" className="pzl-alert">
          <p className="pzl-alert__text">{error}</p>
          {loadState === 'error' ? (
            <button type="button" className="pzl-alert__action" onClick={retryGoogleLoad}>
              Reintentar
            </button>
          ) : null}
        </div>
      ) : null}
      {loadState === 'loading' ? (
        <div className="pza-google__loading" role="status">
          Cargando Google…
        </div>
      ) : null}
      <div
        ref={containerRef}
        aria-busy={busy || loadState === 'loading'}
        className="pza-google__button"
        data-testid="google-signin"
      />
      <div className="pza-divider" aria-hidden="true">
        <span className="pza-divider__line" />o con tu email
        <span className="pza-divider__line" />
      </div>
    </div>
  )
}
