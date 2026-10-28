/**
 * Fragmento de líneas pintadas sobre asfalto (círculo central, mitad de
 * cancha y área; el área solo cuando una card la tapa). Decorativo: aria-hidden y anclado abajo a la derecha de la
 * banda; la banda recorta lo que sobra.
 */
export function CourtLines({ className = '', box = true }: { className?: string; box?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="390"
      height="260"
      viewBox="0 0 390 260"
      className={`pointer-events-none absolute right-0 bottom-0 translate-x-16 sm:translate-x-0 ${className}`}
    >
      <circle cx="390" cy="230" r="120" fill="none" stroke="var(--color-linea)" strokeWidth="3" />
      <line x1="270" y1="0" x2="270" y2="260" stroke="var(--color-linea)" strokeWidth="3" />
      {box ? (
        <rect x="-40" y="196" width="200" height="90" fill="none" stroke="var(--color-white)" strokeOpacity="0.35" strokeWidth="2" />
      ) : null}
    </svg>
  )
}
