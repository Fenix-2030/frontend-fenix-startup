import type { ComunaPickerProps } from '../../components/ComunaPicker'
import type { ConfirmModalProps } from '../../components/ConfirmModal'
import { lazyPage } from '../../lib/lazyPage'

/*
 * SCRUM-190 (review, B3) · Piezas de "Lanzar desafío" (/partidos/nuevo) que el primer paso no pinta:
 * el selector de comunas (panel "Agregar comunas") y el modal de "Retirar desafío". Las dos arrastran
 * Base UI + floating-ui (`vendor-base-ui`, ~50 kB gz): diferidas, la ruta monta y pide sus datos sin
 * esperar ese chunk. Se piden al abrirse (o antes, con `preloadNewMatchPieces`).
 */
export const LazyComunaPicker = lazyPage<ComunaPickerProps>(() =>
  import('../../components/ComunaPicker').then((m) => m.ComunaPicker),
)
export const LazyConfirmModal = lazyPage<ConfirmModalProps>(() =>
  import('../../components/ConfirmModal').then((m) => m.ConfirmModal),
)

/** Baja las dos piezas (setup de Vitest, vía preloadAllRoutes). */
export function preloadNewMatchPieces(): Promise<void[]> {
  return Promise.all([LazyComunaPicker.preload(), LazyConfirmModal.preload()])
}
