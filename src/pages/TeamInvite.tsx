import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ConfirmModal } from '../components/ConfirmModal'
import { LoadingSkeleton } from '../components/LoadingSkeleton'
import { teamDetailPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import {
  MAX_SLOT_DOTS,
  displayUrl,
  expiryText,
  joinedWhen,
  plantelSummary,
  shareText,
  whatsappUrl,
} from '../features/invitacion/invitacionText'
import { personInitials } from '../features/muro/muroText'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { createInviteLink, getTeamInvite, rotateInviteLink } from '../services/invites'
import type { InviteJoined, InviteLink } from '../services/invites'
import { getTeam } from '../services/teams'
import type { TeamDetail } from '../services/teams'
import { errorMessage } from '../utils/errors'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/desafios/lanzar.css'
import '../features/invitacion/invitacion.css'

export const TEAM_INVITE_LOAD_ERROR = 'No pudimos cargar el enlace de invitación. Intenta de nuevo en unos minutos.'
export const TEAM_INVITE_FORBIDDEN = 'Solo quien capitanea el equipo puede invitar por enlace.'
export const TEAM_INVITE_NO_ACCESS = 'No tienes acceso a este equipo.'
export const ROTATE_ERROR = 'No pudimos anular el enlace. El enlace actual sigue sirviendo; intenta de nuevo.'
export const COPIED_TEXT = 'Enlace copiado.'
export const COPY_FAILED_TEXT = 'No pudimos copiarlo. Mantén presionado el enlace para copiarlo a mano.'
export const ROTATED_TEXT = 'Listo: enlace nuevo creado. El anterior ya no sirve.'

type ScreenState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; team: TeamDetail; link: InviteLink; joined: InviteJoined[] }

const TITLE_ID = 'team-invite-title'

function loadErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 403) return TEAM_INVITE_FORBIDDEN
  if (error instanceof ApiError && error.status === 404) return TEAM_INVITE_NO_ACCESS
  return errorMessage(error, TEAM_INVITE_LOAD_ERROR)
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

/**
 * SCRUM-194 · Capitán · "Suma a tu gente" (SPEC SCRUM-192, artboard `Main`): plantel con cupos,
 * enlace de invitación, compartir, copiar, quiénes entraron y anular el enlace.
 */
export function TeamInvite() {
  const { teamId } = useParams<{ teamId: string }>()
  const { accessToken } = useAuth()
  // RequireAuth ya garantiza el token; sin él (sesión cerrándose) no se pinta nada.
  if (accessToken === null || teamId === undefined) {
    return null
  }
  return <TeamInviteScreen key={teamId} accessToken={accessToken} teamId={teamId} />
}

function TeamInviteScreen({ accessToken, teamId }: { accessToken: string; teamId: string }) {
  const logoutOn401 = useLogoutOn401()
  const [state, setState] = useState<ScreenState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [notice, setNotice] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [rotating, setRotating] = useState(false)
  const [rotateError, setRotateError] = useState<string | null>(null)
  const [now] = useState(() => Date.now())
  const linkHeadingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([getTeam(accessToken, teamId, controller.signal), getTeamInvite(accessToken, teamId, controller.signal)])
      .then(async ([team, invite]) => {
        // Sin enlace activo se crea uno: la pantalla siempre abre con algo que compartir.
        const link = invite.link ?? (await createInviteLink(accessToken, teamId))
        if (!controller.signal.aborted) {
          setState({ status: 'ready', team, link, joined: invite.joined })
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbort(error) || logoutOn401(error)) {
          return
        }
        setState({ status: 'error', message: loadErrorMessage(error) })
      })
    return () => controller.abort()
  }, [accessToken, teamId, logoutOn401, reloadKey])

  const backTo = teamDetailPath(teamId)

  async function handleShare(team: TeamDetail, link: InviteLink): Promise<void> {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `Invitación a ${team.name}`, text: shareText(team.name), url: link.url })
        return
      } catch (error) {
        // Quien cierra la hoja de compartir no quiere otra ventana.
        if (isAbort(error)) return
      }
    }
    window.open(whatsappUrl(team.name, link.url), '_blank', 'noopener,noreferrer')
  }

  async function handleCopy(link: InviteLink): Promise<void> {
    setNotice('')
    try {
      await navigator.clipboard.writeText(link.url)
      setNotice(COPIED_TEXT)
    } catch {
      setNotice(COPY_FAILED_TEXT)
    }
  }

  function handleRotate(): void {
    setRotateError(null)
    setNotice('')
    setRotating(true)
    rotateInviteLink(accessToken, teamId)
      .then((link) => {
        setState((current) => (current.status === 'ready' ? { ...current, link } : current))
        setNotice(ROTATED_TEXT)
      })
      .catch((error: unknown) => {
        if (!logoutOn401(error)) {
          setRotateError(errorMessage(error, ROTATE_ERROR))
        }
      })
      .finally(() => {
        setRotating(false)
        setConfirmOpen(false)
      })
  }

  const ready = state.status === 'ready' ? state : null
  const slotDots = ready === null ? 0 : Math.min(Math.max(ready.link.slotsLeft ?? 0, 0), MAX_SLOT_DOTS)

  return (
    <main className="pz-app pzc" aria-labelledby={TITLE_ID}>
      <div className="pzv-col">
        <header>
          <Link to={backTo} className="pzc-back">
            <span aria-hidden="true">←</span> {ready ? ready.team.name : 'Volver al equipo'}
          </Link>
          <h1 id={TITLE_ID} className="pzv-title">
            Suma a tu gente
          </h1>
          <p className="pzv-lead">Comparte el enlace. Quien lo abra entra directo a tu equipo.</p>
        </header>

        {state.status === 'loading' ? (
          <LoadingSkeleton label="Cargando enlace de invitación" layout="detail" />
        ) : null}

        {state.status === 'error' ? (
          <div className="pzv-state">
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

        {ready ? (
          <>
            <section className="pzv-section" aria-label="Plantel">
              <div className="pzv-section__head">
                <h2 className="pzv-h2">Plantel</h2>
                <p className="pzv-meta">{plantelSummary(ready.team.members.length, ready.link.slotsLeft)}</p>
              </div>
              <div className="pzv-plantel" aria-hidden="true">
                {ready.team.members.map((member) => (
                  <span key={member.userId} className="pzv-ficha" data-captain={member.role === 'capitan'}>
                    {personInitials(member.user.name)}
                  </span>
                ))}
                {Array.from({ length: slotDots }, (_, index) => (
                  <span key={index} className="pzv-cupo" />
                ))}
              </div>
            </section>

            <section className="pzv-link-card" aria-label="Enlace de invitación">
              <h2 ref={linkHeadingRef} tabIndex={-1} className="pzv-h2 pzv-h2--plain">
                Enlace de invitación
              </h2>
              <p className="pzv-url" data-testid="invite-url">
                {displayUrl(ready.link.url)}
              </p>
              <button type="button" className="pzv-primary" onClick={() => void handleShare(ready.team, ready.link)}>
                Compartir por WhatsApp
              </button>
              <button type="button" className="pzv-secondary" onClick={() => void handleCopy(ready.link)}>
                Copiar enlace
              </button>
              <p role="status" className="pzv-status">
                {notice}
              </p>
              <p className="pzv-note">{expiryText(ready.link.expiresAt, ready.link.slotsLeft, now)}</p>
            </section>

            <section className="pzv-section" aria-label="Entraron por el enlace">
              <h2 className="pzv-h2">Entraron por el enlace</h2>
              {ready.joined.length === 0 ? (
                <p className="pzv-note">Todavía nadie. Cuando alguien entre con el enlace, aparece aquí.</p>
              ) : (
                <ul className="pzv-joined">
                  {ready.joined.map((person) => (
                    <li key={person.userId} className="pzv-joined__row">
                      <span className="pzv-ficha pzv-ficha--small" aria-hidden="true">
                        {personInitials(person.name)}
                      </span>
                      <span className="pzv-joined__name">{person.name}</span>
                      <span className="pzv-meta">{joinedWhen(person.joinedAt, now)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="pzv-foot">
              {rotateError ? (
                <div role="alert" className="pzl-alert">
                  <p className="pzl-alert__text">{rotateError}</p>
                </div>
              ) : null}
              <button type="button" className="pzv-quiet" onClick={() => setConfirmOpen(true)}>
                Anular este enlace y crear uno nuevo
              </button>
            </div>
          </>
        ) : null}
      </div>

      {confirmOpen ? (
        <ConfirmModal
          title="Anular el enlace"
          message="El enlace actual deja de servir al tiro y se crea uno nuevo. Quienes ya entraron siguen en el equipo."
          confirmLabel="Anular y crear uno nuevo"
          danger
          busy={rotating}
          onConfirm={handleRotate}
          onCancel={() => setConfirmOpen(false)}
          returnFocusFallbackRef={linkHeadingRef}
        />
      ) : null}
    </main>
  )
}
