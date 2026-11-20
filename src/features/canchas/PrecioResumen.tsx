import type { FootballFormat } from '../../constants/formats'
import { PREVIEW_MINUTES, formatCLP, pricePreview } from './precio'

export interface PrecioResumenProps {
  /** Precio por hora en CLP (entero válido). */
  perHour: number
  format: FootballFormat | null
  note?: string | null
}

/**
 * SCRUM-223 · Lo que ve el capitán del precio de una cancha: el partido de 90 minutos y, si la
 * cancha tiene formato, la cuota de cada jugador. Es el mismo bloque en la vista previa del dueño
 * ("Así lo verá el capitán") y en el detalle de la cancha, para que la vista previa no mienta.
 */
export function PrecioResumen({ perHour, format, note }: PrecioResumenProps) {
  const preview = pricePreview(perHour, format)
  return (
    <>
      <p className="pzq-line">
        Partido de {PREVIEW_MINUTES} min: <strong>{formatCLP(preview.total)}</strong>
      </p>
      {preview.players !== null && preview.perPlayer !== null ? (
        <p className="pzq-line">
          Entre {preview.players} jugadores: <strong>{formatCLP(preview.perPlayer)}</strong> cada uno
        </p>
      ) : null}
      {note ? <p className="pzq-note">{note}</p> : null}
    </>
  )
}
