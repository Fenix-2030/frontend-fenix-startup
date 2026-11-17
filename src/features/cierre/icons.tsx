/** SCRUM-198 · Íconos del cierre (decorativos: el nombre accesible va en el botón). */
const base = {
  'aria-hidden': true,
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 3,
  strokeLinecap: 'round',
} as const

export function MinusIcon() {
  return (
    <svg {...base}>
      <line x1="6" y1="12" x2="18" y2="12" />
    </svg>
  )
}

export function PlusIcon() {
  return (
    <svg {...base}>
      <line x1="6" y1="12" x2="18" y2="12" />
      <line x1="12" y1="6" x2="12" y2="18" />
    </svg>
  )
}
