import type { NextMatchShape } from './nextMatchMemory'

/**
 * Textos de muestra, invisibles y fuera del árbol de accesibilidad: solo dan el largo típico de
 * un nombre de equipo y de la línea "día · hora · cancha", para que el esqueleto haga los mismos
 * saltos de línea que la tarjeta real en cada ancho (320, 390, 1280…). Van en `data-muestra` y se
 * pintan con `::before` (review S2): así no son texto del documento, no se seleccionan ni copian
 * y buscar-en-página no los encuentra.
 */
export const PLACEHOLDER_HOME = 'Deportivo del barrio'
export const PLACEHOLDER_AWAY = 'Rival FC'
export const PLACEHOLDER_LINE = 'dom 00 nov · 00:00 · Cancha sintética del barrio'

/**
 * SCRUM-206 (AC-3) · "Tu próximo partido" mientras carga, con la misma geometría que tendrá al
 * llegar los datos: usa las mismas clases que `MatchVersus` y que el estado sin partido, así el
 * alto sale de la misma hoja (fuente, tamaños, paddings y el enlace de 44 px) y no de un número
 * fijo. El texto "Cargando…" se mantiene visible y anunciado (`role="status"`); las formas
 * (escudos, "vs", nombres y enlace) son decorativas y quedan fuera del árbol de accesibilidad.
 */
export function NextMatchPlaceholder({ shape }: { shape: NextMatchShape }) {
  const link = (
    <span className="pzm-link pzm-ghost-link" aria-hidden="true" data-testid="proximo-esqueleto-enlace">
      <span className="pzm-ghost pzm-ghost--link" />
    </span>
  )
  if (shape === 'vacio') {
    return (
      <>
        <p className="pzm-muted" role="status">
          Cargando…
        </p>
        {link}
      </>
    )
  }
  return (
    <>
      <div className="pzm-versus pzm-versus--placeholder" data-testid="proximo-esqueleto">
        <div className="pzm-versus__teams" aria-hidden="true">
          <span className="pzm-versus__side">
            <span className="pzm-shield" />
            <span className="pzm-versus__name">
              <span className="pzm-ghost" data-muestra={PLACEHOLDER_HOME} />
            </span>
          </span>
          <span className="pzm-versus__vs" />
          <span className="pzm-versus__side pzm-versus__side--rival">
            <span className="pzm-shield" />
            <span className="pzm-versus__name">
              <span className="pzm-ghost" data-muestra={PLACEHOLDER_AWAY} />
            </span>
          </span>
        </div>
        <p className="pzm-versus__line pzm-versus__line--placeholder">
          <span className="pzm-versus__loading" role="status">
            Cargando…
          </span>
          <span className="pzm-ghost-space" aria-hidden="true" data-muestra={PLACEHOLDER_LINE} />
        </p>
      </div>
      {link}
    </>
  )
}
