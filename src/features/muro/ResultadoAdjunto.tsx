import type { PostPlayedMatch } from '../../services/posts'
import { Escudo } from '../desafios/Escudo'
import { resultEyebrow, resultSentence } from './resultado'
import { useHeadToHeadShort } from './useHeadToHeadShort'
import '../desafios/bandeja.css'

export interface ResultadoAdjuntoProps {
  match: PostPlayedMatch
  /** Con token se pide el cara a cara (solo en la publicación abierta y la vista previa). */
  headToHeadToken?: string | null
}

/**
 * SPEC SCRUM-192 artboard `Muro-Resultado` · Tarjeta del resultado dentro de una publicación:
 * eyebrow con la fecha, sello "Confirmado", escudos, marcador local – visita con los nombres y la
 * cancha (más el cara a cara si está disponible). La parte visual va `aria-hidden` y el resumen
 * se lee una vez como texto.
 */
export function ResultadoAdjunto({ match, headToHeadToken = null }: ResultadoAdjuntoProps) {
  const h2h = useHeadToHeadShort(headToHeadToken, match.home.teamId, match.away.teamId)
  const line = [match.venueName, h2h].filter(Boolean).join(' · ')

  return (
    <div className="pzm-result" data-testid="post-result">
      <p className="pzc-sr">
        Resultado confirmado: {resultSentence(match)}.{line ? ` ${line}.` : ''}
      </p>
      <div className="pzm-result__visual" aria-hidden="true">
        <div className="pzm-result__top">
          <span className="pzm-result__eyebrow">{resultEyebrow(match.playedAt)}</span>
          <span className="pzm-result__stamp">Confirmado</span>
        </div>
        <div className="pzm-result__score">
          <span className="pzm-result__team">
            <Escudo name={match.home.name} logoUrl={null} />
            <span className="pzm-result__name">{match.home.name}</span>
          </span>
          <span className="pzm-result__numbers">
            {match.result.home}
            <span className="pzm-result__dash"> – </span>
            {match.result.away}
          </span>
          <span className="pzm-result__team" data-side="away">
            <Escudo name={match.away.name} logoUrl={null} />
            <span className="pzm-result__name">{match.away.name}</span>
          </span>
        </div>
        {line ? <span className="pzm-result__line">{line}</span> : null}
      </div>
    </div>
  )
}
