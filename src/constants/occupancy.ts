/**
 * Ocupación de canchas (SCRUM-24): tipos y constantes compartidos entre el servicio
 * (`services/venues.ts`) y la lógica de horarios (`utils/matchSlots.ts`). Vive aquí
 * para que `services/` no dependa de `utils/` (SCRUM-127).
 */

/** El FE pide 2 días: un bloque que empieza a las 23:00 puede cruzar la medianoche. */
export const OCCUPANCY_DAYS = 2

/** Bloque ocupado tal como lo serializa `GET /venues/:id/occupancy` (ISO UTC). */
export interface OccupancyBlock {
  startAt: string
  endAt: string
}
