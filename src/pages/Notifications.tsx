import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { relativeTime } from '../features/muro/muroText'
import { NotificationIcon } from '../features/notificaciones/icons'
import {
  FILTER_LABELS,
  NOTIFICATION_FILTERS,
  filterCount,
  notificationPath,
  notificationSentence,
  notificationText,
  unreadLabel,
} from '../features/notificaciones/notifText'
import type { NotificationFilter } from '../features/notificaciones/notifText'
import { useNotifications } from '../features/notificaciones/useNotifications'
import type { NotificationView } from '../services/notifications'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/notificaciones/notificaciones.css'

export const EMPTY_TITLE = 'Estás al día'
export const EMPTY_TEXT =
  'Te avisaremos cuando te desafíen, respondan tus desafíos, comenten tus publicaciones o alguien se una a tu equipo.'
export const MARKED_TEXT = 'Todas tus notificaciones quedaron como leídas.'

/** Relojes de "hace N min": se refrescan cada minuto. */
const CLOCK_MS = 60_000

/**
 * SCRUM-196 · Lista de notificaciones en `/notificaciones` (SPEC SCRUM-192, artboards `Avisos`
 * y `Avisos-Vacio`; Pizarra D6). Cuelga del muro: no tiene pestaña propia.
 */
export function Notifications() {
  const { accessToken } = useAuth()
  // RequireAuth ya garantiza el token; sin él (sesión cerrándose) no se pinta nada.
  return accessToken === null ? null : <NotificationsScreen accessToken={accessToken} />
}

function NotificationRow({ item, now }: { item: NotificationView; now: number }) {
  const text = notificationText(item)
  const path = notificationPath(item)
  const sentence = notificationSentence(text)
  return (
    <li className="pzn-row" data-unread={!item.read || undefined} data-type={item.type}>
      <span className="pzn-icon" data-tone={text.tone}>
        <NotificationIcon kind={text.icon} />
      </span>
      <div className="pzn-row__body">
        <Link to={path} className="pzn-row__link">
          <span className="pzn-row__text">
            {text.lead ? <strong>{text.lead}</strong> : null}
            {text.lead ? ' ' : null}
            {text.rest}
          </span>
          {text.detail ? <span className="pzn-row__detail">{text.detail}</span> : null}
          <time className="pzn-row__time" dateTime={item.createdAt}>
            {relativeTime(item.createdAt, now)}
          </time>
        </Link>
        {text.action ? (
          <Link to={path} className="pzn-row__action" aria-label={`${text.action}: ${sentence}`}>
            {text.action}
          </Link>
        ) : null}
      </div>
      {item.read ? null : <span role="img" aria-label="Sin leer" className="pzn-dot" />}
    </li>
  )
}

function NotificationsScreen({ accessToken }: { accessToken: string }) {
  const [filter, setFilter] = useState<NotificationFilter>('all')
  const list = useNotifications(accessToken, filter)
  const [now, setNow] = useState(() => Date.now())
  const [announcement, setAnnouncement] = useState('')
  const titleRef = useRef<HTMLHeadingElement>(null)
  const newId = useId()
  const oldId = useId()

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS)
    return () => window.clearInterval(timer)
  }, [])

  const { state } = list
  const items = state.status === 'ready' ? state.items : []
  const fresh = items.filter((item) => !item.read)
  const earlier = items.filter((item) => item.read)
  const hasUnread = fresh.length > 0 || (list.unread !== null && list.unread.total > 0)
  // Vacío total (artboard `Avisos-Vacio`): sin filtros ni "Marcar leídas".
  const nothingAtAll = state.status === 'ready' && items.length === 0 && filter === 'all'

  async function handleMarkAll() {
    if (await list.markAll()) {
      setAnnouncement(MARKED_TEXT)
      // El botón desaparece: el foco va al título de la pantalla.
      titleRef.current?.focus()
    }
  }

  return (
    <main className="pz-app pzc pzn">
      <div className="pzn-wrap">
        <Link to={ROUTES.muro} className="pzn-back">
          ← Muro
        </Link>
        <div className="pzn-head">
          <h1 ref={titleRef} tabIndex={-1} className="pzn-h1">
            Notificaciones
          </h1>
          {hasUnread && !nothingAtAll ? (
            <button
              type="button"
              className="pzn-markall"
              onClick={() => void handleMarkAll()}
              disabled={list.marking}
            >
              Marcar leídas
            </button>
          ) : null}
        </div>
        {list.markError ? (
          <p role="alert" className="pzn-error">
            {list.markError}
          </p>
        ) : null}

        {nothingAtAll ? null : (
          <div role="group" aria-label="Filtrar notificaciones" className="pzn-filters">
            {NOTIFICATION_FILTERS.map((value) => {
              const count = filterCount(value, list.unread)
              return (
                <button
                  key={value}
                  type="button"
                  className="pzn-filter"
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                >
                  <span>{FILTER_LABELS[value]}</span>
                  {count > 0 ? (
                    <span className="pzn-filter__count">
                      <span aria-hidden="true">{count}</span>
                      <span className="pzc-sr">, {unreadLabel(count)}</span>
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>
        )}

        <section aria-label="Lista de notificaciones" aria-busy={state.status === 'loading'}>
          {state.status === 'loading' ? (
            <>
              <p role="status" className="pzc-sr">
                Cargando notificaciones…
              </p>
              {[0, 1, 2].map((index) => (
                <div key={index} className="pzn-skeleton" aria-hidden="true" data-testid="notif-skeleton">
                  <span className="app-skeleton" />
                  <span className="app-skeleton" />
                </div>
              ))}
            </>
          ) : state.status === 'error' ? (
            <div className="pzn-state" role="alert">
              <p>{state.message}</p>
              <button type="button" className="pzc-secondary" onClick={list.retry}>
                Reintentar
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="pzn-empty">
              <span className="pzn-empty__art">
                <NotificationIcon kind="bell" size={48} />
              </span>
              <h2 className="pzn-empty__title">{EMPTY_TITLE}</h2>
              <p className="pzn-empty__text">{EMPTY_TEXT}</p>
              <Link to={ROUTES.muro} className="pzn-primary">
                Volver al muro
              </Link>
            </div>
          ) : (
            <>
              {fresh.length > 0 ? (
                <>
                  <h2 id={newId} className="pzn-h2">
                    Nuevas · {fresh.length}
                  </h2>
                  <ul className="pzn-list" aria-labelledby={newId}>
                    {fresh.map((item) => (
                      <NotificationRow key={item.id} item={item} now={now} />
                    ))}
                  </ul>
                </>
              ) : null}
              {earlier.length > 0 ? (
                <>
                  <h2 id={oldId} className="pzn-h2">
                    Anteriores
                  </h2>
                  <ul className="pzn-list" aria-labelledby={oldId}>
                    {earlier.map((item) => (
                      <NotificationRow key={item.id} item={item} now={now} />
                    ))}
                  </ul>
                </>
              ) : null}
              {list.moreError || state.nextCursor !== null ? (
                <div className="pzn-more">
                  {list.moreError ? (
                    <p role="alert" className="pzn-error">
                      {list.moreError}
                    </p>
                  ) : null}
                  {state.nextCursor !== null ? (
                    <button
                      type="button"
                      className="pzc-secondary"
                      onClick={list.loadMore}
                      disabled={list.loadingMore}
                      aria-disabled={list.loadingMore || undefined}
                    >
                      {list.loadingMore ? 'Cargando…' : 'Cargar más'}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </section>
        <p role="status" className="pzc-sr">
          {announcement}
        </p>
      </div>
    </main>
  )
}
