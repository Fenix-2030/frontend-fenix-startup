import { trackAuth } from '../analytics/events'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { errorMessage } from '../utils/errors'
import { Banner } from './ui/Banner'
import { loadGoogleScript } from './googleScript'

const GOOGLE_FALLBACK_ERROR = 'No pudimos entrar con Google. Intenta de nuevo o usa tu email.'
const SCRIPT_ERROR = 'No pudimos cargar el botón de Google. Revisa tu conexión o desactiva el bloqueador de anuncios.'

export type GoogleSignInMode = 'signin' | 'signup'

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

  const handleCredential = useCallback(
    async (response: GoogleCredentialResponse) => {
      setError(null)
      setBusy(true)
      try {
        const result = await loginWithGoogle(response.credential)
        trackAuth('google', result.isNewUser)
        onSuccess?.(result)
        navigate(ROUTES.home, { replace: true })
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
        const container = containerRef.current
        const gsi = window.google?.accounts.id
        if (cancelled || !container || !gsi) return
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
          theme: 'outline',
          size: 'large',
          shape: 'rectangular',
          logo_alignment: 'center',
          text: mode === 'signup' ? 'signup_with' : 'continue_with',
          // Google acepta 200..400 px: se ajusta al ancho de la tarjeta.
          width: Math.max(200, Math.min(400, Math.floor(container.getBoundingClientRect().width) || 320)),
          locale: 'es',
        })
      })
      .catch(() => {
        if (!cancelled) setError(SCRIPT_ERROR)
      })
    return () => {
      cancelled = true
    }
  }, [clientId, mode])

  return (
    <div className="mb-6">
      {error ? (
        <Banner className="mb-4" role="alert">
          {error}
        </Banner>
      ) : null}
      <div
        ref={containerRef}
        aria-busy={busy}
        className={`flex min-h-11 w-full justify-center ${busy ? 'pointer-events-none opacity-60' : ''}`}
        data-testid="google-signin"
      />
      <div className="mt-6 flex items-center gap-3 text-sm text-tiza" aria-hidden="true">
        <span className="h-px flex-1 bg-borde" />o con tu email
        <span className="h-px flex-1 bg-borde" />
      </div>
    </div>
  )
}
