import { SPORT_LABELS } from '../constants/sports'
import type { SportToken } from '../constants/sports'

export function SportChips({ sports }: { sports: readonly SportToken[] }) {
  return (
    <ul aria-label="Deportes" className="flex flex-wrap gap-1.5">
      {sports.map((sport) => (
        <li key={sport}>
          <span className="inline-flex rounded-full border border-indigo-100 bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
            {SPORT_LABELS[sport]}
          </span>
        </li>
      ))}
    </ul>
  )
}
