import { useState } from 'react'
import type { SportToken } from '../../constants/sports'
import { Cancha } from './Cancha'
import { SPORT_CHIP } from './venueText'

export interface TarjetaData {
  name: string
  /** Comuna ya resuelta ("Comuna sin indicar" si es null). */
  comuna: string
  sports: SportToken[]
  inTeam: boolean
  /** Deporte de la ilustración (el del filtro si la cancha lo tiene). */
  sport: SportToken
  photo?: string
  example?: boolean
}

/**
 * SCRUM-76 · Tarjeta de cancha "Marquesina" (SPEC SCRUM-74 §3): banda con el nombre,
 * escena con foto o ilustración y la info. `dim` = vecina (colores apagados, sin bajar la
 * opacidad del texto). Todo `aria-hidden`: el nombre accesible lo da el botón que la envuelve.
 */
export function TarjetaCancha({ card, dim, tilt = 0 }: { card: TarjetaData; dim: boolean; tilt?: number }) {
  const [failed, setFailed] = useState<string | null>(null)
  const showPhoto = Boolean(card.photo) && failed !== card.photo
  return (
    <div className="pzc-card" data-dim={dim ? '' : undefined} aria-hidden="true">
      <div className="pzc-card__band">
        <span className="pzc-card__name">{card.name}</span>
      </div>
      <div className="pzc-card__scene">
        {/* SCRUM-118: en el momento pico la cancha pasa de vista de pájaro a rasante. */}
        <div className="pzc-card__art" style={tilt ? { transform: `rotateX(${tilt}deg)` } : undefined}>
          {showPhoto ? (
            <img
              className="pzc-card__photo"
              src={card.photo}
              alt=""
              loading="lazy"
              decoding="async"
              onError={() => setFailed(card.photo ?? null)}
            />
          ) : (
            <Cancha sport={card.sport} line={dim ? 'var(--pz-tile)' : 'var(--pz-amarillo)'} />
          )}
        </div>
        {card.example ? <span className="pzc-stamp pzc-stamp--example">Ejemplo</span> : null}
        {card.inTeam && !card.example ? <span className="pzc-stamp">En tus comunas</span> : null}
      </div>
      <div className="pzc-card__info">
        <span className="pzc-card__comuna">{card.comuna}</span>
        <span className="pzc-card__chips">
          {card.sports.map((s) => (
            <span key={s} className="pzc-chip">
              {s === 'basquetbol' ? <span className="pzc-dot" /> : null}
              {SPORT_CHIP[s]}
            </span>
          ))}
        </span>
      </div>
    </div>
  )
}
