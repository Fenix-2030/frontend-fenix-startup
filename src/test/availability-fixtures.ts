import type { AvailabilityDay, AvailabilitySlot, TeamAvailability } from '../services/availability'

/** Fixtures compartidas de la disponibilidad del equipo (excluidas de cobertura). */

const SLOTS: readonly AvailabilitySlot[] = ['manana', 'tarde', 'noche']

/**
 * Resumen del equipo con las 21 casillas. `counts` usa claves `día-franja` ("6-noche": 9);
 * las que no se nombran van en 0.
 */
export function makeTeamAvailability(
  counts: Partial<Record<string, number>> = {},
  totals: { membersTotal?: number; membersAnswered?: number } = {},
): TeamAvailability {
  const slots: TeamAvailability['slots'] = []
  for (let day = 1; day <= 7; day++) {
    for (const slot of SLOTS) {
      slots.push({ day: day as AvailabilityDay, slot, count: counts[`${day}-${slot}`] ?? 0, members: null })
    }
  }
  const membersTotal = totals.membersTotal ?? 12
  return { membersTotal, membersAnswered: totals.membersAnswered ?? membersTotal, slots }
}

/** Nadie del equipo guardó su disponibilidad. */
export const NO_ANSWERS: TeamAvailability = makeTeamAvailability({}, { membersTotal: 12, membersAnswered: 0 })
