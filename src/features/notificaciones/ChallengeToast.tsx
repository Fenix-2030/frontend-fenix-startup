import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listNotifications, markNotificationsRead } from '../../services/notifications'
import type { NotificationView, UnreadCount } from '../../services/notifications'
import { NotificationIcon } from './icons'
import { isToastType, notificationPath, notificationText, toastText } from './notifText'
import { markToastDismissed, wasToastDismissed } from './toastMemory'
import './notificaciones.css'

/** Cuántas notificaciones de partidos se miran para encontrar el aviso más nuevo. */
const TOAST_LOOKUP = 10

export interface ChallengeToastProps {
  accessToken: string
  /** Sin leer vigente: cada refresco con partidos pendientes vuelve a buscar el aviso. */
  unread: UnreadCount | null
  /** Tras "Ver" (la notificación quedó leída) para refrescar la campana. */
  onRead: () => void
}

/**
 * SCRUM-196 AC-2 · Aviso emergente (`role="status"`) sobre el muro, SOLO para un desafío
 * recibido o la respuesta a un desafío: el más nuevo sin leer y sin descartar. Va en el flujo
 * de la página (no flota), así que no tapa acciones. "Ver" lleva al destino y lo marca leído;
 * la X lo descarta en este dispositivo.
 */
export function ChallengeToast({ accessToken, unread, onRead }: ChallengeToastProps) {
  const [found, setFound] = useState<{ token: string; item: NotificationView } | null>(null)
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set())
  const pending = unread !== null && unread.byCategory.partidos > 0

  useEffect(() => {
    if (!pending) return undefined
    const controller = new AbortController()
    listNotifications(accessToken, { category: 'partidos', limit: TOAST_LOOKUP }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return
        const item = page.items.find(
          (candidate) => !candidate.read && isToastType(candidate.type) && !wasToastDismissed(candidate.id),
        )
        setFound(item ? { token: accessToken, item } : null)
      })
      .catch(() => {
        // Sin aviso ante cualquier fallo: la campana sigue mostrando el contador.
      })
    return () => controller.abort()
  }, [accessToken, pending, unread])

  const item =
    pending && found !== null && found.token === accessToken && !closed.has(found.item.id) ? found.item : null

  function close(id: string) {
    markToastDismissed(id)
    setClosed((current) => new Set(current).add(id))
  }

  function see(id: string) {
    close(id)
    markNotificationsRead(accessToken, [id])
      .then(onRead)
      .catch(() => {
        // Si no se pudo marcar, queda sin leer en la lista; la navegación sigue igual.
      })
  }

  const text = item ? toastText(item) : null

  return (
    <div role="status">
      {item && text ? (
        <div className="pzn-toast">
          <span className="pzn-toast__icon">
            <NotificationIcon kind={notificationText(item).icon} />
          </span>
          <p className="pzn-toast__text">
            <strong className="pzn-toast__title">{text.title}</strong>
            {text.detail ? <span className="pzn-toast__detail">{text.detail}</span> : null}
          </p>
          <Link to={notificationPath(item)} className="pzn-toast__see" onClick={() => see(item.id)}>
            Ver
          </Link>
          <button type="button" className="pzn-toast__close" aria-label="Descartar aviso" onClick={() => close(item.id)}>
            <NotificationIcon kind="cross" size={20} />
          </button>
        </div>
      ) : null}
    </div>
  )
}
