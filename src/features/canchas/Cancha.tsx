import type { SportToken } from '../../constants/sports'

interface CanchaProps {
  sport: SportToken
  /** Color de las líneas (por defecto amarillo cancha). */
  line?: string
  strokeWidth?: number
  className?: string
}

/**
 * SCRUM-76 · Ilustración de la cancha vista desde arriba (SPEC SCRUM-74 §3.1), 200×120.
 * Decorativa: el nombre de la cancha va en texto real o en el aria-label del botón.
 */
export function Cancha({ sport, line = 'var(--pz-amarillo)', strokeWidth = 2, className }: CanchaProps) {
  return (
    <svg
      viewBox="0 0 200 120"
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
      className={className}
      data-sport={sport}
      style={{ display: 'block' }}
    >
      <g fill="none" stroke={line} strokeWidth={strokeWidth} strokeLinejoin="round">
        <rect x="6" y="6" width="188" height="108" rx="2" />
        <line x1="100" y1="6" x2="100" y2="114" />
        {sport === 'futbol' ? (
          <>
            <circle cx="100" cy="60" r="16" />
            <rect x="6" y="32" width="26" height="56" />
            <rect x="168" y="32" width="26" height="56" />
            <rect x="6" y="47" width="9" height="26" />
            <rect x="185" y="47" width="9" height="26" />
          </>
        ) : sport === 'basquetbol' ? (
          <>
            <circle cx="100" cy="60" r="12" />
            <rect x="6" y="44" width="38" height="32" />
            <rect x="156" y="44" width="38" height="32" />
            <path d="M6 14 H24 A48 48 0 0 1 24 106 H6" />
            <path d="M194 14 H176 A48 48 0 0 0 176 106 H194" />
          </>
        ) : (
          <>
            <circle cx="100" cy="60" r="10" />
            <line x1="6" y1="60" x2="194" y2="60" />
          </>
        )}
      </g>
      {sport === 'basquetbol' ? (
        <g fill="none" stroke="var(--pz-naranja)" strokeWidth="2">
          <circle cx="14" cy="60" r="3.5" />
          <circle cx="186" cy="60" r="3.5" />
        </g>
      ) : null}
    </svg>
  )
}
