import { useId } from 'react'
import { Link } from 'react-router-dom'
import { ROUTES, teamDetailPath } from '../../constants/routes'
import { teamSportLabel } from '../../constants/teams'
import type { TeamSummary } from '../../services/teams'
import { barHeight, barTone, bestDay, needLine, panelTitle, pendingLabel, playersNeeded, receivedLine, weekAhead } from './panel'
import type { PanelDay } from './panel'
import type { PanelData } from './usePanelCapitan'
import './panel.css'

export const PANEL_EYEBROW = 'Panel del capitán'
export const WEEK_TITLE = 'Disponibilidad de la semana'
export const NO_ANSWERS_TEXT = 'Nadie de tu equipo ha marcado sus días todavía. Pídeles que lo hagan desde su perfil.'
export const AVAILABILITY_ERROR = 'No pudimos cargar la disponibilidad del equipo.'
export const RECEIVED_TITLE = 'Desafíos recibidos'
export const RECEIVED_ERROR = 'No pudimos cargarlos.'
export const NO_RESULTS_LABEL = 'partidos con resultado'
export const NO_FORMAT_TEXT = 'Define el formato del equipo y te decimos si alcanza.'
export const RECEIVED_PATH = `${ROUTES.matches}?tab=recibidos`

/** Texto de muestra invisible: reserva el ancho y los saltos de línea del dato que viene. */
function Ghost({ sample, block = false }: { sample: string; block?: boolean }) {
  return <span className={block ? 'pzp-ghost pzp-ghost--block' : 'pzp-ghost'} data-muestra={sample} aria-hidden="true" />
}

function Stat({ value, of, label }: { value: string; of?: string; label: string }) {
  return (
    <li className="pzp-stat">
      <span className="pzp-stat__value">
        {value}
        {of ? <span className="pzp-stat__of">{of}</span> : null}
      </span>
      <span className="pzp-stat__label">{label}</span>
    </li>
  )
}

function GhostStat({ sample, label }: { sample: string; label: string }) {
  return (
    <li className="pzp-stat" aria-hidden="true">
      <span className="pzp-stat__value">
        <Ghost sample={sample} />
      </span>
      <span className="pzp-stat__label">
        <Ghost sample={label} />
      </span>
    </li>
  )
}

function Bars({
  days,
  best,
  needed,
  membersTotal,
}: {
  days: readonly PanelDay[]
  best: PanelDay | null
  needed: number | null
  membersTotal: number
}) {
  return (
    <ol className="pzp-bars" aria-label="Jugadores disponibles por día">
      {days.map((day) => (
        <li key={day.dayKey} className="pzp-bar" data-tone={barTone(day, best, needed)}>
          <span className="pzc-sr">
            {day.name}: {day.count} de {membersTotal}
          </span>
          <span className="pzp-bar__count" aria-hidden="true">
            {day.count}
          </span>
          <span className="pzp-bar__fill" aria-hidden="true" style={{ height: `${barHeight(day.count, membersTotal)}px` }} />
          <span className="pzp-bar__day" aria-hidden="true">
            {day.short}
          </span>
        </li>
      ))}
    </ol>
  )
}

const GHOST_BARS = [22, 36, 58, 46, 14, 28, 52]

/*
 * Las tres cifras de muestra llevan `key`: el esqueleto (sin equipo todavía) y el panel que carga sus
 * datos comparten los mismos nodos en el mismo orden, así ninguna casilla cambia de lugar al pasar
 * de uno a otro (sin `key`, React reutilizaba la tercera como segunda y el navegador contaba un salto).
 */
const GHOST_AVAILABLE = <GhostStat key="muestra-disponibles" sample="9/12" label="disponibles el sábado" />
const GHOST_RECEIVED = <GhostStat key="muestra-recibidos" sample="2" label="desafíos por responder" />
const GHOST_SINCE = <GhostStat key="muestra-sin-jugar" sample="18 días" label="sin jugar" />

export interface PanelCapitanProps {
  /** Equipo que capitaneo; `null` mientras cargan los equipos (se reserva el alto). */
  team: TeamSummary | null
  data: PanelData
  hasNextMatch: boolean
  /** Reloj del muro (ms). */
  now: number
}

/**
 * SCRUM-234 · Panel del capitán en el Muro (lienzo "Gestion-1-Muro"): disponibles el mejor día,
 * desafíos por responder, días sin jugar, las barras de la semana y los desafíos recibidos.
 * La estructura y los altos son los mismos cargando y con datos, así el panel no empuja el muro.
 * Solo datos a nivel de equipo: cuántos pueden, nunca quiénes.
 */
export function PanelCapitan({ team, data, hasNextMatch, now }: PanelCapitanProps) {
  const titleId = useId()
  const weekId = useId()

  if (team === null) {
    return (
      <section className="pzm-card pzp" aria-busy="true" data-testid="panel-esqueleto">
        <p className="pzc-eyebrow">{PANEL_EYEBROW}</p>
        <p className="pzp-title" role="status">
          <span className="pzc-sr">Cargando el panel del capitán…</span>
          <Ghost sample="Tienes gente para jugar." block />
          <Ghost sample="Falta el rival." block />
        </p>
        <ul className="pzp-stats" aria-hidden="true">
          {GHOST_AVAILABLE}
          {GHOST_RECEIVED}
          {GHOST_SINCE}
        </ul>
        <div className="pzp-week" aria-hidden="true">
          <p className="pzp-h3">{WEEK_TITLE}</p>
          <div className="pzp-bars">
            {GHOST_BARS.map((height, index) => (
              <span key={index} className="pzp-bar" data-tone="falta">
                <span className="pzp-bar__count">&nbsp;</span>
                <span className="pzp-bar__fill" style={{ height: `${height}px` }} />
                <span className="pzp-bar__day">&nbsp;</span>
              </span>
            ))}
          </div>
          <p className="pzp-note" />
        </div>
        <div className="pzp-received" aria-hidden="true">
          <span className="pzp-received__text">
            <span className="pzp-received__title">{RECEIVED_TITLE}</span>
            <span className="pzp-received__line">
              <Ghost sample="Nadie espera tu respuesta." />
            </span>
          </span>
        </div>
      </section>
    )
  }

  const { availability, received, sincePlayed } = data
  const ready = availability.status === 'ready' ? availability.value : null
  const days = ready ? weekAhead(ready, new Date(now)) : []
  const best = ready ? bestDay(days) : null
  const needed = playersNeeded(team)
  const answered = ready?.membersAnswered ?? 0
  const title = ready ? panelTitle({ answered, best, needed, hasNextMatch }) : null
  const formatName = needed === null ? null : teamSportLabel(team)
  const note = ready && best ? needLine(formatName, needed, best) : null

  return (
    <section className="pzm-card pzp" aria-labelledby={titleId}>
      <p className="pzc-eyebrow">
        {PANEL_EYEBROW} · {team.name}
      </p>
      <h2 id={titleId} className="pzp-title">
        {title ? (
          <>
            <span className="pzp-title__line">{title.lead}</span>{' '}
            <span className="pzp-title__line pzm-accent">{title.accent}</span>
          </>
        ) : availability.status === 'loading' ? (
          <>
            <span className="pzc-sr">{PANEL_EYEBROW}</span>
            <Ghost sample="Tienes gente para jugar." block />
            <Ghost sample="Falta el rival." block />
          </>
        ) : (
          <span className="pzp-title__line">{PANEL_EYEBROW}</span>
        )}
      </h2>

      <ul className="pzp-stats">
        {availability.status === 'loading' ? GHOST_AVAILABLE : null}
        {ready ? (
          answered === 0 ? (
            <Stat value={String(answered)} of={`/${ready.membersTotal}`} label="marcaron sus días" />
          ) : (
            <Stat
              value={String(best?.count ?? 0)}
              of={`/${ready.membersTotal}`}
              label={best ? `disponibles el ${best.name}` : 'disponibles esta semana'}
            />
          )
        ) : null}
        {received.status === 'loading' ? GHOST_RECEIVED : null}
        {received.status === 'ready' ? (
          <Stat value={String(received.value.total)} label={pendingLabel(received.value.total)} />
        ) : null}
        {sincePlayed.status === 'loading' ? GHOST_SINCE : null}
        {sincePlayed.status === 'ready' ? (
          sincePlayed.value !== null ? (
            <Stat
              value={String(sincePlayed.value)}
              of={sincePlayed.value === 1 ? ' día' : ' días'}
              label="sin jugar"
            />
          ) : (
            // Sin ningún partido cerrado con resultado no hay "días sin jugar": se dice lo que la
            // app sabe y la fila conserva sus tres cifras (no se reacomoda al llegar el dato).
            <Stat value="0" label={NO_RESULTS_LABEL} />
          )
        ) : null}
      </ul>

      <section className="pzp-week" aria-labelledby={weekId}>
        <h3 id={weekId} className="pzp-h3">
          {WEEK_TITLE}
        </h3>
        {availability.status === 'loading' ? (
          <>
            <p role="status" className="pzc-sr">
              Cargando la disponibilidad…
            </p>
            <div className="pzp-bars" aria-hidden="true">
              {GHOST_BARS.map((height, index) => (
                <span key={index} className="pzp-bar" data-tone="falta">
                  <span className="pzp-bar__count">&nbsp;</span>
                  <span className="pzp-bar__fill" style={{ height: `${height}px` }} />
                  <span className="pzp-bar__day">&nbsp;</span>
                </span>
              ))}
            </div>
            <p className="pzp-note" />
          </>
        ) : null}
        {availability.status === 'error' ? <p className="pzp-note pzp-note--solo">{AVAILABILITY_ERROR}</p> : null}
        {ready && answered === 0 ? (
          <div className="pzp-note pzp-note--solo">
            <p className="pzp-note__text">{NO_ANSWERS_TEXT}</p>
            <Link to={ROUTES.availability} className="pzm-link">
              Marcar mis días
            </Link>
          </div>
        ) : null}
        {ready && answered > 0 ? (
          <>
            <Bars days={days} best={best} needed={needed} membersTotal={ready.membersTotal} />
            <p className="pzp-note">
              {note ??
                (team.sport === 'futbol' && needed === null ? (
                  <>
                    {NO_FORMAT_TEXT}{' '}
                    <Link to={teamDetailPath(team.id)} className="pzp-note__link">
                      Ver equipo
                    </Link>
                  </>
                ) : best ? (
                  `El ${best.name} pueden ${best.count}.`
                ) : (
                  'Esta semana nadie marcó un día en que pueda.'
                ))}
            </p>
          </>
        ) : null}
      </section>

      {received.status === 'ready' && received.value.total > 0 ? (
        <Link to={RECEIVED_PATH} className="pzp-received pzp-received--link">
          <span className="pzp-received__text">
            <span className="pzp-received__title">{RECEIVED_TITLE}</span>
            <span className="pzp-received__line">{receivedLine(received.value.names, received.value.total)}</span>
          </span>
          <svg
            aria-hidden="true"
            className="pzp-received__chevron"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 5l7 7-7 7" />
          </svg>
        </Link>
      ) : (
        <div className="pzp-received">
          <span className="pzp-received__text">
            <span className="pzp-received__title">{RECEIVED_TITLE}</span>
            <span className="pzp-received__line">
              {received.status === 'loading' ? (
                <Ghost sample="Nadie espera tu respuesta." />
              ) : received.status === 'error' ? (
                RECEIVED_ERROR
              ) : (
                receivedLine([], 0)
              )}
            </span>
          </span>
        </div>
      )}
    </section>
  )
}
