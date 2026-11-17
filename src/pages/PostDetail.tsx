import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { PostActions } from '../features/muro/PostActions'
import { PostCard } from '../features/muro/PostCard'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { deletePost, getPost } from '../services/posts'
import type { PostView } from '../services/posts'
import { errorMessage } from '../utils/errors'
import { decodeJwtSubject } from '../utils/jwt'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/muro/muro.css'
import '../features/notificaciones/notificaciones.css'

export const POST_ERROR = 'No pudimos cargar la publicación.'
export const POST_GONE = 'Esta publicación ya no está disponible.'
export const DELETE_ERROR = 'No pudimos borrar la publicación. Intenta de nuevo.'

/** Relojes de "hace N min": se refrescan cada minuto. */
const CLOCK_MS = 60_000

interface Loaded {
  key: string
  post: PostView | null
  /** `null` con `post === null` = 404 (no existe o no es visible). */
  error: string | null
}

/**
 * SCRUM-196 AC-6 · Publicación abierta desde una notificación, en `/muro/p/:postId` (SPEC
 * SCRUM-192, artboard `Muro-Publicacion`): la publicación con sus comentarios desplegados, el
 * comentario de la notificación resaltado (`?comentario=`) y el campo para responder.
 */
export function PostDetail() {
  const { accessToken } = useAuth()
  // RequireAuth ya garantiza el token; sin él (sesión cerrándose) no se pinta nada.
  return accessToken === null ? null : <PostDetailScreen accessToken={accessToken} />
}

function PostDetailScreen({ accessToken }: { accessToken: string }) {
  const { postId = '' } = useParams()
  const [searchParams] = useSearchParams()
  const commentId = searchParams.get('comentario') ?? undefined
  const { user } = useAuth()
  const navigate = useNavigate()
  const logoutOn401 = useLogoutOn401()
  const [attempt, setAttempt] = useState(0)
  const key = `${postId}|${attempt}`
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    getPost(accessToken, postId, controller.signal)
      .then((post) => {
        if (!controller.signal.aborted) setLoaded({ key, post, error: null })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) return
        const gone = error instanceof ApiError && error.status === 404
        setLoaded({ key, post: null, error: gone ? null : errorMessage(error, POST_ERROR) })
      })
    return () => controller.abort()
  }, [accessToken, key, logoutOn401, postId])

  const current = loaded !== null && loaded.key === key ? loaded : null
  const post = current?.post ?? null
  // El `sub` del access token es el id del usuario (sesión restaurada sin /me).
  const myId = user?.id ?? decodeJwtSubject(accessToken)
  const mine = post !== null && myId !== null && post.author.id === myId

  const handleDelete = useCallback(
    async (target: PostView) => {
      try {
        await deletePost(accessToken, target.id)
      } catch (error) {
        if (logoutOn401(error)) return
        // 404: ya no existe o ya no es visible; se sale igual.
        if (!(error instanceof ApiError && error.status === 404)) {
          throw new Error(errorMessage(error, DELETE_ERROR), { cause: error })
        }
      }
      navigate(ROUTES.notifications, { replace: true })
    },
    [accessToken, logoutOn401, navigate],
  )

  return (
    <main className="pz-app pzc pzm pzn">
      <div className="pzn-wrap">
        <Link to={ROUTES.notifications} className="pzn-back">
          ← Notificaciones
        </Link>
        <h1 className="pzn-h1 pzn-h1--post">{mine ? 'Tu publicación' : 'Publicación'}</h1>
        <div className="pzn-post" aria-busy={current === null}>
          {current === null ? (
            <>
              <p role="status" className="pzc-sr">
                Cargando publicación…
              </p>
              <div className="pzm-card pzm-skeleton" aria-hidden="true" data-testid="post-skeleton">
                <span className="pzm-skeleton__line" />
                <span className="pzm-skeleton__line pzm-skeleton__line--short" />
              </div>
            </>
          ) : post === null ? (
            <div className="pzm-card pzm-state" role="alert">
              <p>{current.error ?? POST_GONE}</p>
              {current.error !== null ? (
                <button type="button" className="pzc-secondary" onClick={() => setAttempt((value) => value + 1)}>
                  Reintentar
                </button>
              ) : (
                <Link to={ROUTES.muro} className="pzm-link">
                  Ir al muro
                </Link>
              )}
            </div>
          ) : (
            <PostCard
              post={post}
              mine={mine}
              now={now}
              onDelete={handleDelete}
              headToHeadToken={accessToken}
              actions={
                <PostActions
                  post={post}
                  accessToken={accessToken}
                  now={now}
                  defaultOpen
                  highlightCommentId={commentId}
                  onChange={(change) =>
                    setLoaded((prev) => (prev === null || prev.post === null ? prev : { ...prev, post: change(prev.post) }))
                  }
                />
              }
            />
          )}
        </div>
      </div>
    </main>
  )
}
