import type { RefObject } from 'react'
import { Modal } from './Modal'

export interface ConfirmModalProps {
  title: string
  message: string
  confirmLabel: string
  /** Texto del botón que descarta el modal (default "Cancelar"). */
  cancelLabel?: string
  /** true = acción destructiva (rojo); false = acción primaria (indigo). */
  danger?: boolean
  /** true mientras la acción está en curso: deshabilita ambos botones. */
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
  /** Ver Modal.returnFocusFallbackRef: destino de foco si el disparador ya no existe al cerrar. */
  returnFocusFallbackRef?: RefObject<HTMLElement | null>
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
      <p className="mb-4 text-sm text-gray-700">{message}</p>
      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="h-11 rounded-md border border-gray-300 bg-white px-4 font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className={`h-11 rounded-md px-4 font-semibold text-white disabled:opacity-60 ${
            danger ? 'bg-red-600 hover:bg-red-700' : 'bg-indigo-600 hover:bg-indigo-700'
          }`}
        >
          {busy ? 'Procesando…' : confirmLabel}
        </button>
      </div>
    </Modal>
  )
}
