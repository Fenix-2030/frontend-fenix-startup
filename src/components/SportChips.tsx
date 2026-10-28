import { SPORT_LABELS } from '../constants/sports'
import type { SportToken } from '../constants/sports'

export function SportChips({ sports }: { sports: readonly SportToken[] }) {
  return (
    <ul aria-label="Deportes" className="flex flex-wrap gap-1.5">
      {sports.map((sport) => (
        <li key={sport}>
          <span className="inline-flex rounded-full bg-losa px-2.5 py-0.5 text-sm font-semibold text-asfalto">
            {SPORT_LABELS[sport]}
          </span>
        </li>
      ))}
    </ul>
  )
}
