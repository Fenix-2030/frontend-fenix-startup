import { clsx } from 'clsx'
import type { ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

/**
 * tailwind-merge no conoce la escala tipográfica propia (`text-t1`…`text-t3`, index.css): sin
 * esto la tomaría por un color y la borraría al combinarla con `text-popover-foreground`.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: ['t1', 't2', 't3'] }],
    },
  },
})

/**
 * SCRUM-179 · Utilidad `cn` de shadcn/ui: compone clases condicionales (`clsx`) y resuelve
 * conflictos de Tailwind (`tailwind-merge`), así quien usa un componente de `components/ui/`
 * puede sobrescribir una clase (p. ej. `p-6`) sin duplicarla.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
