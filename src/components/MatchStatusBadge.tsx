import { MATCH_STATUS_CLASSES, MATCH_STATUS_LABELS } from '../constants/matches'
import type { MatchStatus } from '../services/matches'

/** Estado del partido: color + texto (nunca solo color). */
export function MatchStatusBadge({ status }: { status: MatchStatus }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
        MATCH_STATUS_CLASSES[status] ?? MATCH_STATUS_CLASSES.rechazado
      }`}
    >
      {MATCH_STATUS_LABELS[status] ?? status}
    </span>
  )
}
