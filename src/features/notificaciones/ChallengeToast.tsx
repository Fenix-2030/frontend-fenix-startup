import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { Link } from 'react-router-dom'
import { listNotifications, markNotificationsRead } from '../../services/notifications'
import type { NotificationView, UnreadCount } from '../../services/notifications'
import { decodeJwtSubject } from '../../utils/jwt'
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
  /** Al descartar con teclado el aviso se desmonta: el foco va a este elemento (la campana). */
  returnFocusRef?: RefObject<HTMLElement>
}

/**
 * SCRUM-196 AC-2 · Aviso emergente (`role="status"`) sobre el muro, SOLO para un desafío
 * recibido o la respuesta a un desafío: el más nuevo sin leer y sin descartar. Va en el flujo
 * de la página (no flota), así que no tapa acciones. "Ver" lleva al destino y lo marca leído;
 * la X lo descarta para este usuario en este dispositivo y devuelve el foco a la campana.
 */
export function ChallengeToast({ accessToken, unread, onRead, returnFocusRef }: ChallengeToastProps) {
  // Clave por usuario de los avisos descartados (el `sub` del access token). Si el token no se
  // puede decodificar no se persiste nada: los descartes quedan solo en memoria de la pantalla,
  // nunca en una lista compartida.
  const userId = decodeJwtSubject(accessToken)
  const [found, setFound] = useState<{ token: string; item: NotificationView } | null>(null)
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set())
  /** Mismo conjunto que `closed`, legible desde la búsqueda sin volver a pedir la lista. */
  const closedRef = useRef<Set<string>>(new Set())
  const pending = unread != null && unread.byCategory.partidos > 0

  useEffect(() => {
    if (!pending) return undefined
    const controller = new AbortController()
    listNotifications(accessToken, { category: 'partidos', limit: TOAST_LOOKUP }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return
        const item = page.items.find(
          (candidate) =>
            !candidate.read &&
            isToastType(candidate.type) &&
            !closedRef.current.has(candidate.id) &&
            !(userId !== null && wasToastDismissed(userId, candidate.id)),
        )
        setFound(item ? { token: accessToken, item } : null)
      })
      .catch(() => {
        // Sin aviso ante cualquier fallo: la campana sigue mostrando el contador.
      })
    return () => controller.abort()
  }, [accessToken, pending, unread, userId])

  const item =
    pending && found !== null && found.token === accessToken && !closed.has(found.item.id) ? found.item : null

  function close(id: string) {
    if (userId !== null) markToastDismissed(userId, id)
    closedRef.current.add(id)
    setClosed((current) => new Set(current).add(id))
  }

  function dismiss(id: string) {
    close(id)
    // El botón desaparece con el aviso: sin esto el foco caería en <body>.
    returnFocusRef?.current?.focus()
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
          <button type="button" className="pzn-toast__close" aria-label="Descartar aviso" onClick={() => dismiss(item.id)}>
            <NotificationIcon kind="cross" size={20} />
          </button>
        </div>
      ) : null}
    </div>
  )
}
