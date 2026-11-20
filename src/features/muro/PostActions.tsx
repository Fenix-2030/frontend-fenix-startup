import { useId, useRef, useState } from 'react'
import { useLogoutOn401 } from '../../hooks/useLogoutOn401'
import { cheerPost, uncheerPost } from '../../services/posts'
import type { PostView } from '../../services/posts'
import { CommentsPanel } from './CommentsPanel'
import { StarIcon } from './PostCard'
import { commentsLabel } from './muroText'

export const CHEER_ERROR = 'No pudimos registrar tu ¡Vamos!. Intenta de nuevo.'

export interface PostActionsProps {
  post: PostView
  accessToken: string
  now: number
  /** Cambia la publicación en el feed (contadores). */
  onChange: (change: (post: PostView) => PostView) => void
  /** SCRUM-196: los comentarios parten desplegados (publicación abierta desde una notificación). */
  defaultOpen?: boolean
  /** SCRUM-196: comentario a resaltar dentro del panel. */
  highlightCommentId?: string
}

/**
 * SCRUM-173 · "¡Vamos!" optimista (PUT/DELETE cheer, idempotentes) con vuelta atrás si falla,
 * y "Comentar" / "N comentarios" que despliega los comentarios (`aria-expanded`).
 */
export function PostActions({
  post,
  accessToken,
  now,
  onChange,
  defaultOpen = false,
  highlightCommentId,
}: PostActionsProps) {
  const panelId = useId()
  const logoutOn401 = useLogoutOn401()
  const [open, setOpen] = useState(defaultOpen)
  const [cheerError, setCheerError] = useState<string | null>(null)
  // Un toque mientras la petición anterior sigue en vuelo se ignora (no se cruzan PUT y DELETE).
  const pendingRef = useRef(false)

  async function toggleCheer() {
    if (pendingRef.current) return
    pendingRef.current = true
    setCheerError(null)
    const previous = { cheersCount: post.cheersCount, cheeredByMe: post.cheeredByMe }
    const next = !previous.cheeredByMe
    onChange((current) => ({
      ...current,
      cheeredByMe: next,
      cheersCount: Math.max(0, current.cheersCount + (next ? 1 : -1)),
    }))
    try {
      const state = next ? await cheerPost(accessToken, post.id) : await uncheerPost(accessToken, post.id)
      onChange((current) => ({ ...current, cheersCount: state.cheersCount, cheeredByMe: state.cheeredByMe }))
    } catch (error) {
      onChange((current) => ({ ...current, ...previous }))
      if (!logoutOn401(error)) setCheerError(CHEER_ERROR)
    } finally {
      pendingRef.current = false
    }
  }

  return (
    <>
      <div className="pzm-actions">
        <button
          type="button"
          className="pzm-action"
          aria-pressed={post.cheeredByMe}
          onClick={() => void toggleCheer()}
        >
          <StarIcon filled={post.cheeredByMe} />
          <span>¡Vamos! · {post.cheersCount}</span>
        </button>
        <button
          type="button"
          className="pzm-action"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() => setOpen((value) => !value)}
        >
          <span>{commentsLabel(post.commentsCount)}</span>
        </button>
      </div>
      {cheerError ? (
        <p role="alert" className="pzm-error">
          {cheerError}
        </p>
      ) : null}
      {open ? (
        <CommentsPanel
          id={panelId}
          postId={post.id}
          accessToken={accessToken}
          now={now}
          highlightId={highlightCommentId}
          onCountChange={(delta) =>
            onChange((current) => ({ ...current, commentsCount: Math.max(0, current.commentsCount + delta) }))
          }
        />
      ) : null}
    </>
  )
}
