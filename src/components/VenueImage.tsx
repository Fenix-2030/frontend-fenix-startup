import { useState } from 'react'

export interface VenueImageProps {
  src?: string
  alt: string
  className?: string
}

/** Imagen de cancha con placeholder (cancha pintada) si no hay foto o la URL no carga (onError). */
export function VenueImage({ src, alt, className = '' }: VenueImageProps) {
  // Guarda la URL que falló: si cambia el src, vuelve a intentar sin efecto.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  if (!src || failedSrc === src) {
    // Sin foto: líneas de cancha tenues sobre asfalto (decorativo; el nombre va en aria-label).
    return (
      <div role="img" aria-label={alt} className={`relative overflow-hidden bg-asfalto ${className}`}>
        <svg
          aria-hidden="true"
          viewBox="0 0 200 120"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 h-full w-full"
        >
          <rect x="12" y="12" width="176" height="96" fill="none" stroke="var(--color-white)" strokeOpacity="0.22" strokeWidth="2" />
          <line x1="100" y1="12" x2="100" y2="108" stroke="var(--color-white)" strokeOpacity="0.22" strokeWidth="2" />
          <circle cx="100" cy="60" r="18" fill="none" stroke="var(--color-white)" strokeOpacity="0.22" strokeWidth="2" />
          <rect x="12" y="38" width="26" height="44" fill="none" stroke="var(--color-white)" strokeOpacity="0.22" strokeWidth="2" />
          <rect x="162" y="38" width="26" height="44" fill="none" stroke="var(--color-white)" strokeOpacity="0.22" strokeWidth="2" />
        </svg>
      </div>
    )
  }

  return <img src={src} alt={alt} loading="lazy" onError={() => setFailedSrc(src)} className={`object-cover ${className}`} />
}
