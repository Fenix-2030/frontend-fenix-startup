import { Link } from 'react-router-dom'
import { matchDetailPath } from '../../constants/routes'
import type { HeadToHead, MatchSummary } from '../../services/matches'
import type { RivalTeam } from '../../services/teams'
import { headToHeadRecord } from './gestion'
import './gestion.css'

export const ALREADY_CHALLENGED_TEXT = 'Ya te desafió.'
export const ALREADY_CHALLENGED_LINK = 'Responde eso primero'

export interface RivalFichaProps {
  rival: RivalTeam
  /** Historial entre ambos; `null` mientras carga o si falló. */
  headToHead: HeadToHead | null
  /** Desafío de ese rival que sigo sin responder. */
  pending: MatchSummary | null
}

/**
 * SCRUM-235 · Ficha del rival elegido (lienzo "Gestion-2-Rival"): historial entre ambos (G-E-P),
 * partidos jugados, comunas en común y el aviso "Ya te desafió" si tengo un desafío suyo sin
 * responder. Solo datos que la app tiene: asistencia y demora en responder del rival no existen.
 * Sin historial ni desafío pendiente no pinta nada: la fila queda como la vista normal.
 */
export function RivalFicha({ rival, headToHead, pending }: RivalFichaProps) {
  const record = headToHeadRecord(headToHead)
  if (record === null && pending === null) return null
  return (
    <div className="pzg-ficha" role="group" aria-label={`Ficha de ${rival.name}`}>
      {record !== null && headToHead !== null ? (
        <dl className="pzg-ficha__stats">
          <div className="pzg-ficha__stat">
            <dt>entre ustedes (G-E-P)</dt>
            <dd>{record}</dd>
          </div>
          <div className="pzg-ficha__stat">
            <dt>{headToHead.played === 1 ? 'partido jugado' : 'partidos jugados'}</dt>
            <dd>{headToHead.played}</dd>
          </div>
          <div className="pzg-ficha__stat">
            <dt>{rival.sharedComunas === 1 ? 'comuna en común' : 'comunas en común'}</dt>
            <dd>{rival.sharedComunas}</dd>
          </div>
        </dl>
      ) : null}
      {pending !== null ? (
        <p className="pzg-ficha__notice">
          {ALREADY_CHALLENGED_TEXT}{' '}
          <Link to={matchDetailPath(pending.id)} className="pzg-ficha__link">
            {ALREADY_CHALLENGED_LINK}
          </Link>
        </p>
      ) : null}
    </div>
  )
}
