import type { AvailabilityDay, AvailabilityMember, AvailabilitySlot, TeamAvailability } from '../services/availability'

/** Fixtures compartidas de la disponibilidad del equipo (excluidas de cobertura). */

const SLOTS: readonly AvailabilitySlot[] = ['manana', 'tarde', 'noche']

/**
 * Resumen del equipo con las 21 casillas. `counts` usa claves `día-franja` ("6-noche": 9);
 * las que no se nombran van en 0. `members` (misma clave) es la lista que solo recibe el capitán:
 * la casilla que la trae cuenta a esas personas.
 */
export function makeTeamAvailability(
  counts: Partial<Record<string, number>> = {},
  totals: { membersTotal?: number; membersAnswered?: number } = {},
  members: Partial<Record<string, AvailabilityMember[]>> = {},
): TeamAvailability {
  const slots: TeamAvailability['slots'] = []
  for (let day = 1; day <= 7; day++) {
    for (const slot of SLOTS) {
      const who = members[`${day}-${slot}`] ?? null
      slots.push({
        day: day as AvailabilityDay,
        slot,
        count: who === null ? (counts[`${day}-${slot}`] ?? 0) : who.length,
        members: who,
      })
    }
  }
  const membersTotal = totals.membersTotal ?? 12
  return { membersTotal, membersAnswered: totals.membersAnswered ?? membersTotal, slots }
}

/** Nadie del equipo guardó su disponibilidad. */
export const NO_ANSWERS: TeamAvailability = makeTeamAvailability({}, { membersTotal: 12, membersAnswered: 0 })
