import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ConfirmModal } from '../../components/ConfirmModal'
import type { PostView } from '../../services/posts'
import { MatchVersus } from './MatchVersus'
import { audienceLabel, commentsLabel, personInitials, relativeTime } from './muroText'

export interface PostCardProps {
  post: PostView
  /** true si la publicación es del usuario (avatar amarillo). */
  mine: boolean
  now: number
  /** Borra la publicación; rechaza con un mensaje para mostrar si falla. */
  onDelete: (post: PostView) => Promise<void>
  /** Animación de entrada (publicación recién creada). */
  fresh?: boolean
  /** Acciones "¡Vamos!" y comentarios; si no se pasan, se muestran los contadores (slice 1). */
  actions?: ReactNode
}

export function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" className="pzm-star" data-filled={filled}>
      <path
        d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** Contadores de la publicación sin interacción (la interacción llega con SCRUM-173). */
export function StaticPostActions({ post }: { post: PostView }) {
  return (
    <div className="pzm-actions">
      <button type="button" className="pzm-action" aria-pressed={post.cheeredByMe} disabled>
        <StarIcon filled={post.cheeredByMe} />
        <span>¡Vamos! · {post.cheersCount}</span>
      </button>
      <button type="button" className="pzm-action" aria-expanded={false} disabled>
        <span>{commentsLabel(post.commentsCount)}</span>
      </button>
    </div>
  )
}

/**
 * SPEC SCRUM-169 §4 · Publicación del muro. El cuerpo es texto plano (React lo escapa; nunca
 * HTML) con `white-space: pre-line`. El menú "···" existe solo si `canDelete`.
 */
export function PostCard({ post, mine, now, onDelete, fresh = false, actions }: PostCardProps) {
  const menuId = useId()
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuOpen) return undefined
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        menuButtonRef.current?.focus()
      }
    }
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node
      if (!menuRef.current?.contains(target) && !menuButtonRef.current?.contains(target)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointer)
    }
  }, [menuOpen])

  async function confirmDelete() {
    setBusy(true)
    setDeleteError(null)
    try {
      await onDelete(post)
    } catch (error) {
      // onDelete rechaza siempre con un Error cuyo mensaje es apto para el usuario.
      setDeleteError((error as Error).message)
      setBusy(false)
    }
  }

  const time = relativeTime(post.createdAt, now)

  return (
    <article
      className="pzm-card pzm-post"
      data-fresh={fresh || undefined}
      aria-label={`Publicación de ${post.author.nombre}`}
    >
      <header className="pzm-post__head">
        <span className="pzm-avatar" data-mine={mine} aria-hidden="true">
          {personInitials(post.author.nombre)}
        </span>
        <p className="pzm-post__meta">
          <strong className="pzm-post__author">{post.author.nombre}</strong>
          <span className="pzm-post__audience"> · {audienceLabel(post.audience)}</span>
          {time ? (
            <>
              <span aria-hidden="true"> · </span>
              <time className="pzm-post__time" dateTime={post.createdAt}>
                {time}
              </time>
            </>
          ) : null}
        </p>
        {post.canDelete ? (
          <div className="pzm-menu">
            <button
              ref={menuButtonRef}
              type="button"
              className="pzm-menu__button"
              aria-label="Más opciones"
              aria-expanded={menuOpen}
              aria-controls={menuOpen ? menuId : undefined}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <circle cx="5" cy="12" r="2" />
                <circle cx="12" cy="12" r="2" />
                <circle cx="19" cy="12" r="2" />
              </svg>
            </button>
            {menuOpen ? (
              <div ref={menuRef} id={menuId} className="pzm-menu__list">
                <button
                  type="button"
                  className="pzm-menu__item"
                  onClick={() => {
                    setMenuOpen(false)
                    setDeleteError(null)
                    setConfirming(true)
                  }}
                >
                  Borrar publicación
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </header>

      <p className="pzm-post__body">{post.body}</p>

      {post.match ? <MatchVersus match={post.match} /> : null}

      {actions ?? <StaticPostActions post={post} />}

      {confirming ? (
        <ConfirmModal
          title="¿Borrar esta publicación?"
          message="Se borra para todos. No se puede deshacer."
          confirmLabel="Borrar"
          cancelLabel="Volver"
          danger
          busy={busy}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setConfirming(false)}
          returnFocusFallbackRef={menuButtonRef}
        >
          {deleteError ? (
            <p role="alert" className="mb-4 text-base text-cono">
              {deleteError}
            </p>
          ) : null}
        </ConfirmModal>
      ) : null}
    </article>
  )
}
