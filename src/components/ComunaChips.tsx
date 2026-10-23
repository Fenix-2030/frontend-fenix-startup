import type { Comuna } from '../services/comunas'

/** Chips de comunas (solo lectura), mismo estilo que SportChips. */
export function ComunaChips({ comunas, label = 'Comunas' }: { comunas: readonly Comuna[]; label?: string }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-1.5">
      {comunas.map((comuna) => (
        <li key={comuna.id}>
          <span className="inline-flex rounded-full border border-indigo-100 bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
            {comuna.nombre}
          </span>
        </li>
      ))}
    </ul>
  )
}
