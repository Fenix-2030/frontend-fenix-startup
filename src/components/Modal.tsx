import { useEffect, useId, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'

export interface ModalProps {
  title: string
  onClose: () => void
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
].join(',')

/**
 * Modal accesible del design system: role=dialog + aria-modal, título
 * referenciado por aria-labelledby, foco inicial en el botón cerrar,
 * cierre con Escape o click en el overlay (bloqueable con closeDisabled),
 * focus trap (Tab/Shift+Tab ciclan dentro) y restauración del foco al
 * elemento previo al desmontar (o a returnFocusFallbackRef si ese elemento
 * ya no existe).
 */
export function Modal({
  title,
  onClose,
  closeDisabled = false,
  returnFocusFallbackRef,
  children,
}: ModalProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  // Última versión de la prop, leída en el cleanup del efecto de montaje.
  const fallbackRef = useRef(returnFocusFallbackRef)
  useEffect(() => {
    fallbackRef.current = returnFocusFallbackRef
  }, [returnFocusFallbackRef])

  // Foco inicial + restauración: corren UNA vez (mount/unmount). El robo de
  // foco del input en cada re-render del padre (review S4) venía de que este
  // efecto dependía de onClose; ahora onClose solo re-registra el listener.
  useEffect(() => {
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeRef.current?.focus()
    // Con el botón ✕ deshabilitado (busy) no hay a dónde enfocar: el foco va al
    // contenedor del diálogo (tabIndex=-1) para no escaparse al documento.
    if (!dialogRef.current?.contains(document.activeElement)) {
      dialogRef.current?.focus()
    }
    return () => {
      // D2: si el disparador se desmontó mientras el modal estaba abierto,
      // focus() sobre un nodo desconectado es un no-op y el foco quedaría en
      // <body>; en ese caso se usa el destino alternativo provisto por el padre.
      if (previouslyFocused?.isConnected) {
        previouslyFocused.focus()
        return
      }
      fallbackRef.current?.current?.focus()
    }
  }, [])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (!closeDisabled) {
          onClose()
        }
        return
      }
      if (event.key !== 'Tab') {
        return
      }
      const dialog = dialogRef.current
      if (!dialog) {
        return
      }
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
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
  }, [onClose, closeDisabled])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-asfalto/70 p-4"
      onClick={closeDisabled ? undefined : onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-cancha bg-superficie p-5 shadow-pintada focus:outline-none sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={titleId} className="pt-2 text-t3 titulo text-asfalto">
            {title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            disabled={closeDisabled}
            aria-label="Cerrar"
            className="-mt-1 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-cancha text-tiza hover:bg-losa hover:text-asfalto disabled:opacity-60"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
              <path d="m5 5 10 10M15 5 5 15" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
