import { useEffect, useRef, useState } from 'react'
import type { MouseEvent, ReactNode, RefObject } from 'react'
import { Dialog } from '@base-ui/react/dialog'

export interface ModalProps {
  title: string
  onClose: () => void
  /** true = ajusta el espacio disponible cuando cambia el viewport visible, incluido el teclado móvil. */
  adaptiveViewport?: boolean
  /** true = cierre bloqueado (mutación en curso): ✕ deshabilitado y Escape/overlay no cierran. */
  closeDisabled?: boolean
  /**
   * Destino de foco alternativo al cerrar (SCRUM-44 D2). Se usa SOLO si el
   * elemento que tenía el foco al abrir ya no está en el documento (p. ej. la
   * fila del miembro quitado o las acciones que desaparecen tras transferir la
   * capitanía); así el foco no cae en <body>. Debe ser enfocable (tabIndex=-1
   * si no es interactivo).
   */
  returnFocusFallbackRef?: RefObject<HTMLElement | null>
  children: ReactNode
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
]
  // Las guardas de foco de Base UI (tabindex=0) no cuentan como destino.
  .map((selector) => `${selector}:not([data-base-ui-focus-guard])`)
  .join(',')

/**
 * Modal accesible del design system, sobre el Dialog de Base UI (SCRUM-179; las mismas
 * primitivas que `ui/dialog`, con las clases Multicancha de siempre).
 * API pública sin cambios: montado = abierto; el padre lo desmonta para cerrarlo.
 *
 * Base UI aporta role=dialog, aria-labelledby desde el título, Escape (respeta el
 * stopPropagation de ComunaPicker), resto de la página aria-hidden/inert, bloqueo de scroll y
 * guardas de foco. Aquí se conserva lo propio, con el mismo comportamiento síncrono de antes:
 * aria-modal, foco inicial en ✕ (o en el contenedor si ✕ está deshabilitado), Tab/Shift+Tab en
 * los bordes, restauración del foco (con el destino alternativo D2), cierre bloqueable con
 * closeDisabled y click en el overlay.
 *
 * El portal se monta EN EL LUGAR del componente (no en <body>): así el modal sigue dentro del
 * scope de su pantalla (`.pz-app`, `.pzd [role=dialog] :focus-visible`…) y se ve igual que antes.
 * El aspecto es el Multicancha de siempre (sin regresión visual); el tema Pizarra lo usa
 * `ui/dialog` para los diálogos nuevos (adopción incremental).
 */
export function Modal({
  title,
  onClose,
  adaptiveViewport = false,
  closeDisabled = false,
  returnFocusFallbackRef,
  children,
}: ModalProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  // Elemento con foco al abrir, leído en el primer render (antes de que nada mueva el foco).
  const [opener] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  )

  // Tab/Shift+Tab en los bordes: se resuelve aquí, síncrono, antes de que el navegador mueva el
  // foco (las guardas de Base UI redirigen un tick después y quedan de respaldo para el foco que
  // llega desde fuera, p. ej. el cursor virtual de un lector de pantalla).
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const dialog = popupRef.current
      if (event.key !== 'Tab' || !dialog) {
        return
      }
      // Base UI pone tabindex=0 también en su ✕ deshabilitado: se descarta todo lo `disabled`.
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) => !element.hasAttribute('disabled'),
      )
      if (focusable.length === 0) {
        // Nada enfocable (p. ej. busy): Tab no debe salir del diálogo.
        event.preventDefault()
        dialog.focus()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      if (event.shiftKey) {
        if (active === first || !dialog.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (active === last || !dialog.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  function handleOpenChange(open: boolean) {
    if (!open && !closeDisabled) {
      onClose()
    }
  }

  function handleOverlayClick(event: MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget && !closeDisabled) {
      onClose()
    }
  }

  return (
    <>
      <div ref={hostRef} className="contents" />
      <Dialog.Root open modal disablePointerDismissal onOpenChange={handleOpenChange}>
        <Dialog.Portal container={hostRef} className="contents">
          <Dialog.Viewport
            ref={viewportRef}
            className={
              adaptiveViewport
                ? 'fixed inset-x-0 top-[var(--modal-viewport-offset-top,0px)] z-50 flex h-[var(--modal-viewport-height,100dvh)] items-start justify-center bg-asfalto/70 px-[max(1rem,env(safe-area-inset-left))] pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:items-center'
                : 'fixed inset-0 z-50 flex items-center justify-center bg-asfalto/70 p-4'
            }
            onClick={handleOverlayClick}
          >
            {adaptiveViewport ? <SyncVisualViewport viewportRef={viewportRef} popupRef={popupRef} /> : null}
            <Dialog.Popup
              ref={popupRef}
              tabIndex={-1}
              aria-modal="true"
              initialFocus={false}
              finalFocus={false}
              className={
                adaptiveViewport
                  ? 'max-h-full w-full max-w-md overflow-y-auto overscroll-contain scroll-py-4 rounded-cancha bg-superficie p-5 shadow-pintada focus:outline-none sm:p-6'
                  : 'max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-cancha bg-superficie p-5 shadow-pintada focus:outline-none sm:p-6'
              }
            >
              <div className="mb-4 flex items-start justify-between gap-4">
                <Dialog.Title className="pt-2 text-t3 titulo text-asfalto">{title}</Dialog.Title>
                <Dialog.Close
                  ref={closeRef}
                  disabled={closeDisabled}
                  aria-label="Cerrar"
                  className="-mt-1 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-cancha text-tiza hover:bg-losa hover:text-asfalto disabled:opacity-60"
                >
                  <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
                    <path d="m5 5 10 10M15 5 5 15" />
                  </svg>
                </Dialog.Close>
              </div>
              <FocusOnMount
                opener={opener}
                closeRef={closeRef}
                popupRef={popupRef}
                returnFocusFallbackRef={returnFocusFallbackRef}
              />
              {children}
            </Dialog.Popup>
          </Dialog.Viewport>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}

function SyncVisualViewport({
  viewportRef,
  popupRef,
}: {
  viewportRef: RefObject<HTMLDivElement | null>
  popupRef: RefObject<HTMLDivElement | null>
}) {
  useEffect(() => {
    const visualViewport = window.visualViewport
    const viewport = viewportRef.current
    if (!visualViewport || !viewport) {
      return
    }
    const visualViewportElement = visualViewport
    const viewportElement = viewport
    let focusFrame: number | undefined

    function syncBounds() {
      viewportElement.style.setProperty('--modal-viewport-height', `${visualViewportElement.height}px`)
      viewportElement.style.setProperty('--modal-viewport-offset-top', `${visualViewportElement.offsetTop}px`)
    }

    function handleResize() {
      syncBounds()
      if (focusFrame !== undefined) {
        cancelAnimationFrame(focusFrame)
      }
      focusFrame = requestAnimationFrame(() => {
        const popup = popupRef.current
        const activeElement = document.activeElement
        if (popup && activeElement instanceof HTMLElement && popup.contains(activeElement)) {
          activeElement.scrollIntoView({ block: 'nearest' })
        }
      })
    }

    syncBounds()
    visualViewportElement.addEventListener('resize', handleResize)
    visualViewportElement.addEventListener('scroll', syncBounds)
    return () => {
      visualViewportElement.removeEventListener('resize', handleResize)
      visualViewportElement.removeEventListener('scroll', syncBounds)
      if (focusFrame !== undefined) {
        cancelAnimationFrame(focusFrame)
      }
    }
  }, [viewportRef, popupRef])

  return null
}

interface FocusOnMountProps {
  opener: HTMLElement | null
  closeRef: RefObject<HTMLButtonElement | null>
  popupRef: RefObject<HTMLDivElement | null>
  returnFocusFallbackRef?: RefObject<HTMLElement | null>
}

/**
 * Foco inicial + restauración. Vive DENTRO del popup porque el portal monta su contenido un
 * commit después que Modal (el contenedor es un ref): así el efecto corre cuando ✕ ya existe.
 * Corre UNA vez (mount/unmount) y de forma síncrona, como antes (S4: un re-render del padre no
 * roba el foco). Base UI no mueve el foco (initialFocus/finalFocus = false): un solo dueño.
 */
function FocusOnMount({ opener, closeRef, popupRef, returnFocusFallbackRef }: FocusOnMountProps) {
  // Última versión de la prop, leída en el cleanup del efecto de montaje.
  const fallbackRef = useRef(returnFocusFallbackRef)
  useEffect(() => {
    fallbackRef.current = returnFocusFallbackRef
  }, [returnFocusFallbackRef])

  useEffect(() => {
    const close = closeRef.current
    if (close && !close.disabled) {
      close.focus()
    } else {
      // Con el ✕ deshabilitado (busy) el foco va al contenedor (tabIndex=-1) para no escaparse.
      popupRef.current?.focus()
    }
    return () => {
      // D2: si el disparador se desmontó mientras el modal estaba abierto, focus() sobre un nodo
      // desconectado es un no-op y el foco quedaría en <body>; se usa el destino alternativo.
      if (opener?.isConnected) {
        opener.focus()
        return
      }
      fallbackRef.current?.current?.focus()
    }
  }, [opener, closeRef, popupRef])
  return null
}
