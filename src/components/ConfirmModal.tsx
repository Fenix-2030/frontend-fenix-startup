import type { ReactNode, RefObject } from 'react'
import { Modal } from './Modal'
import { Button } from './ui/Button'

export interface ConfirmModalProps {
  title: string
  message: string
  confirmLabel: string
  /** Texto del botón que descarta el modal (default "Cancelar"). */
  cancelLabel?: string
  /** true = acción destructiva (cono); false = acción primaria (cancha). */
  danger?: boolean
  /** true mientras la acción está en curso: deshabilita ambos botones. */
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
  /** Ver Modal.returnFocusFallbackRef: destino de foco si el disparador ya no existe al cerrar. */
  returnFocusFallbackRef?: RefObject<HTMLElement | null>
  /** Contenido extra bajo el mensaje (p. ej. el aviso de cancelación tardía). */
  children?: ReactNode
}

/** Confirmación explícita sobre modal (eliminar/archivar, transferir capitanía, quitar). */
export function ConfirmModal({
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancelar',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
  returnFocusFallbackRef,
  children,
}: ConfirmModalProps) {
  // S2: con la mutación en vuelo el modal no debe descartarse por Escape,
  // overlay ni botón ✕ (la acción seguiría corriendo y luego navegaría solo).
  const handleClose = busy ? () => undefined : onCancel
  return (
    <Modal
      title={title}
      onClose={handleClose}
      closeDisabled={busy}
      returnFocusFallbackRef={returnFocusFallbackRef}
    >
      <p className="mb-5 text-base text-asfalto">{message}</p>
      {children}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="quiet" onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </Button>
        <Button variant={danger ? 'dangerSolid' : 'primary'} onClick={onConfirm} disabled={busy}>
          {busy ? 'Procesando…' : confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}
