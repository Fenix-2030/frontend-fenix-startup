import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { LoadingSkeleton } from '../components/LoadingSkeleton'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useToast } from '../context/toast-context'
import { teamInitials } from '../features/desafios/bandeja'
import { EnlaceNoDisponible } from '../features/invitacion/EnlaceNoDisponible'
import { nextMatchLine, plantelLabel, sportLabel } from '../features/invitacion/invitacionText'
import { clearPendingInvite, readPendingInvite, rememberPendingInvite } from '../features/invitacion/pendingInvite'
import { ApiError } from '../services/api'
import { acceptInvite, getInvite, inviteUnavailableReason } from '../services/invites'
import type { InviteUnavailableReason, InviteView } from '../services/invites'
import { errorMessage } from '../utils/errors'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/desafios/lanzar.css'
import '../features/invitacion/invitacion.css'

export const INVITE_LOAD_ERROR = 'No pudimos cargar la invitación. Intenta de nuevo en unos minutos.'
export const INVITE_ACCEPT_ERROR = 'No pudimos unirte al equipo. Intenta de nuevo.'
export const INVITE_PRIVACY_NOTE = 'Al unirte, el equipo verá tu nombre. Tu correo solo lo ve quien capitanea el equipo.'

type InviteState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'unavailable'; reason: InviteUnavailableReason; invite: InviteView | null; afterAccept: boolean }
  | { status: 'ready'; invite: InviteView }

const TITLE_ID = 'invite-title'

/** AC-5 · `noindex` mientras la invitación está en pantalla, y título propio de la pestaña. */
function useInviteDocument(): void {
  useEffect(() => {
    const previousTitle = document.title
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex, nofollow'
    document.head.appendChild(meta)
    document.title = 'Invitación · Fénix'
    return () => {
      meta.remove()
      document.title = previousTitle
    }
  }, [])
}

/**
 * SCRUM-194 · Invitación por enlace, ruta pública `/i/:token` (SPEC SCRUM-192, artboards
 * `Invitacion` e `Invitacion-Vencida`). Sin sesión, "Unirme al equipo" pasa por registro (o login
 * con "Ya tengo cuenta") y al volver acepta sola. Tras unirse va al muro (AC-4).
 */
export function Invite() {
  const { token = '' } = useParams<{ token: string }>()
  return <InviteScreen key={token} token={token} />
}

function InviteScreen({ token }: { token: string }) {
  const { accessToken, status: authStatus, logout } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [state, setState] = useState<InviteState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [accepting, setAccepting] = useState(false)
  const [acceptError, setAcceptError] = useState<string | null>(null)
  const autoTried = useRef(false)

  useInviteDocument()

  useEffect(() => {
    const controller = new AbortController()
    getInvite(token, controller.signal)
      .then((invite) => {
        if (!controller.signal.aborted) {
          setState({ status: 'ready', invite })
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return
        }
        const reason = inviteUnavailableReason(error)
        if (reason !== null) {
          clearPendingInvite()
          setState({ status: 'unavailable', reason, invite: null, afterAccept: false })
          return
        }
        setState({ status: 'error', message: errorMessage(error, INVITE_LOAD_ERROR) })
      })
    return () => controller.abort()
  }, [token, reloadKey])

  const accept = useCallback(
    async (sessionToken: string, invite: InviteView) => {
      setAcceptError(null)
      setAccepting(true)
      try {
        const result = await acceptInvite(sessionToken, token)
        clearPendingInvite()
        showToast(result.alreadyMember ? `Ya eres de ${invite.team.name}` : `¡Listo! Ya eres de ${invite.team.name}`)
        navigate(ROUTES.muro, { replace: true })
      } catch (error) {
        setAccepting(false)
        if (error instanceof ApiError && error.status === 401) {
          // Sesión vencida: se entra de nuevo y la invitación se acepta al volver.
          rememberPendingInvite(token)
          void logout()
          navigate(ROUTES.login)
          return
        }
        const reason = inviteUnavailableReason(error)
        if (reason !== null) {
          clearPendingInvite()
          setState({ status: 'unavailable', reason, invite, afterAccept: true })
          return
        }
        setAcceptError(errorMessage(error, INVITE_ACCEPT_ERROR))
      }
    },
    [token, showToast, navigate, logout],
  )

  // Vuelta de registro/login con esta invitación pendiente: se acepta sola, una vez.
  useEffect(() => {
    if (state.status !== 'ready' || authStatus !== 'ready' || accessToken === null || autoTried.current) {
      return
    }
    if (readPendingInvite() === token) {
      autoTried.current = true
      const invite = state.invite
      // Fuera del cuerpo del efecto: `accept` cambia estado (regla set-state-in-effect).
      queueMicrotask(() => void accept(accessToken, invite))
    }
  }, [state, authStatus, accessToken, token, accept])

  function goToAuth(route: string): void {
    rememberPendingInvite(token)
    navigate(route)
  }

  const signedIn = accessToken !== null
  const authLoading = authStatus === 'loading'

  return (
    <main className="pz-app pzc" aria-labelledby={state.status === 'ready' ? TITLE_ID : undefined}>
      <div className="pzv-col">
        <p className="pzv-brand">Fénix</p>

        {state.status === 'loading' ? <LoadingSkeleton label="Cargando invitación" layout="detail" /> : null}

        {state.status === 'error' ? (
          <div className="pzv-state">
            <h1 className="pzv-title">Invitación</h1>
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
          </div>
        ) : null}

        {state.status === 'unavailable' ? (
          <EnlaceNoDisponible
            reason={state.reason}
            invite={state.invite}
            signedIn={signedIn}
            focusTitle={state.afterAccept}
          />
        ) : null}

        {state.status === 'ready' ? (
          <>
            <div className="pzv-hero">
              <span className="pzv-escudo" aria-hidden="true">
                {teamInitials(state.invite.team.name)}
              </span>
              <p className="pzv-lead">
                <strong>{state.invite.invitedBy.name}</strong> te invita a jugar en
              </p>
              <h1 id={TITLE_ID} className="pzv-title pzv-title--team">
                {state.invite.team.name}
              </h1>
            </div>
            <dl className="pzv-facts">
              <div className="pzv-fact">
                <dt>Deporte</dt>
                <dd>{sportLabel(state.invite.team.sport)}</dd>
              </div>
              <div className="pzv-fact">
                <dt>Comuna</dt>
                <dd>{state.invite.team.comuna ?? '—'}</dd>
              </div>
              <div className="pzv-fact">
                <dt>Plantel</dt>
                <dd>{plantelLabel(state.invite.team.memberCount, state.invite.team.maxMembers)}</dd>
              </div>
            </dl>
            {state.invite.nextMatch ? (
              <div className="pzv-next">
                <p className="pzv-next__label">Próximo partido</p>
                <p className="pzv-next__line">{nextMatchLine(state.invite.nextMatch)}</p>
                <p className="pzv-next__venue">{state.invite.nextMatch.venueName}</p>
              </div>
            ) : null}
            <div className="pzv-foot">
              {acceptError ? (
                <div role="alert" className="pzl-alert">
                  <p className="pzl-alert__text">{acceptError}</p>
                </div>
              ) : null}
              <button
                type="button"
                className="pzv-primary"
                disabled={accepting || authLoading}
                onClick={() => {
                  if (accessToken === null) {
                    goToAuth(ROUTES.register)
                  } else {
                    void accept(accessToken, state.invite)
                  }
                }}
              >
                {accepting ? 'Uniéndote…' : 'Unirme al equipo'}
              </button>
              {signedIn || authLoading ? null : (
                <button type="button" className="pzv-secondary" onClick={() => goToAuth(ROUTES.login)}>
                  Ya tengo cuenta
                </button>
              )}
              <p className="pzv-note pzv-note--center">{INVITE_PRIVACY_NOTE}</p>
            </div>
          </>
        ) : null}
      </div>
    </main>
  )
}
