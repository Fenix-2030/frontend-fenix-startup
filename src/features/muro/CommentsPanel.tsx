import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ConfirmModal } from '../../components/ConfirmModal'
import { useLogoutOn401 } from '../../hooks/useLogoutOn401'
import { ApiError } from '../../services/api'
import {
  COMMENTS_PAGE_SIZE,
  COMMENT_BODY_MAX,
  OFFENSIVE_CONTENT_MESSAGE,
  createComment,
  deleteComment,
  isOffensiveContent,
  listComments,
} from '../../services/posts'
import type { CommentView } from '../../services/posts'
import { errorMessage } from '../../utils/errors'
import { relativeTime } from './muroText'

export const COMMENTS_ERROR = 'No pudimos cargar los comentarios.'
export const COMMENT_ERROR = 'No pudimos enviar el comentario. Intenta de nuevo.'
export const COMMENT_DELETE_ERROR = 'No pudimos borrar el comentario. Intenta de nuevo.'

export interface CommentsPanelProps {
  id: string
  postId: string
  accessToken: string
  now: number
  /** +1 al comentar, −1 al borrar: el contador vive en la publicación. */
  onCountChange: (delta: number) => void
  /** SCRUM-196: comentario a resaltar (el que originó la notificación). */
  highlightId?: string
}

/** SCRUM-196: tope de comentarios que se cargan solos buscando el resaltado (orden asc). */
export const HIGHLIGHT_SEEK_MAX = 100

interface Loaded {
  attempt: number
  error: string | null
  items: CommentView[]
  nextCursor: string | null
}

function mergeUnique(current: readonly CommentView[], incoming: readonly CommentView[]): CommentView[] {
  const seen = new Set(current.map((comment) => comment.id))
  return [...current, ...incoming.filter((comment) => !seen.has(comment.id))]
}

/**
 * SPEC SCRUM-169 §4 · Comentarios desplegables de una publicación (orden `createdAt asc`):
 * lista paginada con "Ver más", formulario con el mismo manejo del 422 que el composer y
 * "Borrar" en los comentarios con `canDelete`. Todo el texto es plano.
 */
export function CommentsPanel({ id, postId, accessToken, now, onCountChange, highlightId }: CommentsPanelProps) {
  const inputId = useId()
  const errorId = useId()
  const logoutOn401 = useLogoutOn401()
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLHeadingElement>(null)
  const highlightRef = useRef<HTMLLIElement>(null)
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState<string | null>(null)
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<CommentView | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    listComments(accessToken, postId, { limit: COMMENTS_PAGE_SIZE }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return
        setLoaded({ attempt, error: null, items: page.items, nextCursor: page.nextCursor })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) return
        setLoaded({ attempt, error: errorMessage(error, COMMENTS_ERROR), items: [], nextCursor: null })
      })
    return () => controller.abort()
  }, [accessToken, attempt, logoutOn401, postId])

  const current = loaded !== null && loaded.attempt === attempt ? loaded : null
  // SCRUM-196: los comentarios van del más antiguo al más nuevo, así que el resaltado puede
  // estar en una página posterior: se sigue cargando hasta encontrarlo (con tope).
  const highlightFound = highlightId !== undefined && (current?.items.some((item) => item.id === highlightId) ?? false)
  const seekCursor =
    highlightId !== undefined &&
    current !== null &&
    current.error === null &&
    !highlightFound &&
    current.items.length < HIGHLIGHT_SEEK_MAX
      ? current.nextCursor
      : null

  useEffect(() => {
    if (seekCursor === null) return undefined
    const controller = new AbortController()
    listComments(accessToken, postId, { limit: COMMENTS_PAGE_SIZE, cursor: seekCursor }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return
        setLoaded((prev) =>
          prev === null ? prev : { ...prev, items: mergeUnique(prev.items, page.items), nextCursor: page.nextCursor },
        )
      })
      .catch(() => {
        // Sin resaltado: quedan los comentarios ya cargados y "Ver más" sigue disponible.
      })
    return () => controller.abort()
  }, [accessToken, postId, seekCursor])

  useEffect(() => {
    // jsdom no implementa scrollIntoView; en navegadores lleva el comentario a la vista.
    if (highlightFound) highlightRef.current?.scrollIntoView?.({ block: 'center' })
  }, [highlightFound])

  const length = body.trim().length
  const canSend = length > 0 && length <= COMMENT_BODY_MAX && !sending

  async function loadMore() {
    if (current === null || current.nextCursor === null || loadingMore) return
    setLoadingMore(true)
    setMoreError(null)
    try {
      const page = await listComments(accessToken, postId, { limit: COMMENTS_PAGE_SIZE, cursor: current.nextCursor })
      setLoaded((prev) =>
        prev === null ? prev : { ...prev, items: mergeUnique(prev.items, page.items), nextCursor: page.nextCursor },
      )
    } catch (error) {
      if (!logoutOn401(error)) setMoreError(errorMessage(error, COMMENTS_ERROR))
    } finally {
      setLoadingMore(false)
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSend) return
    setSending(true)
    setFormError(null)
    try {
      const comment = await createComment(accessToken, postId, body.trim())
      setLoaded((prev) => (prev === null ? prev : { ...prev, items: mergeUnique(prev.items, [comment]) }))
      setBody('')
      onCountChange(1)
    } catch (error) {
      if (logoutOn401(error)) return
      setFormError(
        isOffensiveContent(error) ? errorMessage(error, OFFENSIVE_CONTENT_MESSAGE) : errorMessage(error, COMMENT_ERROR),
      )
      inputRef.current?.focus()
    } finally {
      setSending(false)
    }
  }

  async function confirmDelete(comment: CommentView) {
    setDeleting(true)
    setDeleteError(null)
    try {
      await deleteComment(accessToken, postId, comment.id)
    } catch (error) {
      if (logoutOn401(error)) return
      // 404: ya no existe; se quita igual.
      if (!(error instanceof ApiError && error.status === 404)) {
        setDeleteError(errorMessage(error, COMMENT_DELETE_ERROR))
        setDeleting(false)
        return
      }
    }
    setLoaded((prev) => (prev === null ? prev : { ...prev, items: prev.items.filter((item) => item.id !== comment.id) }))
    onCountChange(-1)
    setDeleting(false)
    setConfirming(null)
    // El botón "Borrar" ya no existe: el foco va al título de la lista.
    window.setTimeout(() => listRef.current?.focus(), 0)
  }

  return (
    <section id={id} className="pzm-comments" aria-label="Comentarios">
      <h3 ref={listRef} tabIndex={-1} className="pzc-sr">
        Comentarios
      </h3>
      {current === null ? (
        <p role="status" className="pzm-muted">
          Cargando comentarios…
        </p>
      ) : current.error !== null ? (
        <div role="alert" className="pzm-comments__state">
          <p className="pzm-muted">{current.error}</p>
          <button type="button" className="pzm-link pzm-link--button" onClick={() => setAttempt((v) => v + 1)}>
            Reintentar
          </button>
        </div>
      ) : (
        <>
          {current.items.length > 0 ? (
            <ul className="pzm-comments__list">
              {current.items.map((comment) => (
                <li
                  key={comment.id}
                  ref={comment.id === highlightId ? highlightRef : undefined}
                  className="pzm-comment"
                  data-highlight={comment.id === highlightId || undefined}
                >
                  {comment.id === highlightId ? <span className="pzc-sr">Comentario de la notificación</span> : null}
                  <p className="pzm-comment__meta">
                    <strong className="pzm-post__author">{comment.author.nombre}</strong>
                    <span aria-hidden="true"> · </span>
                    <time dateTime={comment.createdAt}>{relativeTime(comment.createdAt, now)}</time>
                  </p>
                  <p className="pzm-comment__body">{comment.body}</p>
                  {comment.canDelete ? (
                    <button
                      type="button"
                      className="pzm-comment__delete"
                      aria-label={`Borrar comentario de ${comment.author.nombre}`}
                      onClick={() => {
                        setDeleteError(null)
                        setConfirming(comment)
                      }}
                    >
                      Borrar
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="pzm-muted">Todavía no hay comentarios.</p>
          )}
          {moreError ? (
            <p role="alert" className="pzm-error">
              {moreError}
            </p>
          ) : null}
          {current.nextCursor !== null ? (
            <button
              type="button"
              className="pzm-link pzm-link--button"
              onClick={() => void loadMore()}
              disabled={loadingMore}
            >
              {loadingMore ? 'Cargando…' : 'Ver más'}
            </button>
          ) : null}
        </>
      )}

      <form className="pzm-comments__form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <label htmlFor={inputId} className="pzc-sr">
          Escribe un comentario…
        </label>
        <input
          ref={inputRef}
          id={inputId}
          className="pzm-comments__input"
          placeholder="Escribe un comentario…"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          aria-invalid={formError !== null || length > COMMENT_BODY_MAX || undefined}
          aria-describedby={formError ? errorId : undefined}
          autoComplete="off"
        />
        <button type="submit" className="pzm-publish" disabled={!canSend}>
          {sending ? 'Enviando…' : 'Enviar'}
        </button>
        {length > COMMENT_BODY_MAX ? (
          <p className="pzm-counter" data-over="true">
            {length}/{COMMENT_BODY_MAX}
          </p>
        ) : null}
        {formError ? (
          <p id={errorId} role="alert" className="pzm-error pzm-comments__error">
            {formError}
          </p>
        ) : null}
      </form>

      {confirming ? (
        <ConfirmModal
          title="¿Borrar este comentario?"
          message="No se puede deshacer."
          confirmLabel="Borrar"
          cancelLabel="Volver"
          danger
          busy={deleting}
          onConfirm={() => void confirmDelete(confirming)}
          onCancel={() => setConfirming(null)}
          returnFocusFallbackRef={listRef}
        >
          {deleteError ? (
            <p role="alert" className="mb-4 text-base text-cono">
              {deleteError}
            </p>
          ) : null}
        </ConfirmModal>
      ) : null}
    </section>
  )
}
