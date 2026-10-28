import type { Comuna } from '../services/comunas'

/** Chips de comunas (solo lectura), mismo estilo que SportChips. */
export function ComunaChips({ comunas, label = 'Comunas' }: { comunas: readonly Comuna[]; label?: string }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-1.5">
      {comunas.map((comuna) => (
        <li key={comuna.id}>
          <span className="inline-flex rounded-full bg-losa px-2.5 py-0.5 text-sm font-semibold text-asfalto">
            {comuna.nombre}
          </span>
        </li>
      ))}
    </ul>
  )
}
