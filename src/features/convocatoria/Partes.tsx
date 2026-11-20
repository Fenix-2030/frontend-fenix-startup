import { Menu } from '@base-ui/react/menu'
import type { ReactNode } from 'react'
import type { MatchDetail } from '../../services/matches'
import type { CallupResponse, CallupRole } from '../../services/callup'
import { matchSides } from '../../utils/matchTeams'
import { Escudo } from '../desafios/Escudo'
import { teamInitials } from '../desafios/bandeja'
import { ROLE_LABELS, callupWhen, responseLabel } from './convocatoria'
import type { Placement } from './convocatoria'

/** Encabezado del partido: los dos escudos, cuándo, dónde y filas extra (puesto, cuota). */
export function MatchHeader({ match, extra }: { match: MatchDetail; extra?: ReactNode }) {
  const { proponente, rival } = matchSides(match.teams)
  const home = proponente?.name ?? 'Equipo'
  const away = rival?.name ?? 'Rival'
  return (
    <section className="pzcv-card" aria-label="Partido">
      <div className="pzcv-versus">
        <Escudo name={home} logoUrl={proponente?.logoUrl ?? null} />
        <Escudo name={away} logoUrl={rival?.logoUrl ?? null} />
        <span className="pzcv-versus__names">
          {home} <span className="pzcv-versus__vs">vs</span> {away}
        </span>
      </div>
      <dl className="pzcv-meta">
        <div>
          <dt>Cuándo</dt>
          <dd>{callupWhen(match.startAt)}</dd>
        </div>
        <div>
          <dt>Dónde</dt>
          <dd>{match.venue.name}</dd>
        </div>
        {extra}
      </dl>
    </section>
  )
}

interface FichaBase {
  name: string
  isCaptain?: boolean
  /** `null` = no convocado. */
  role: CallupRole | null
  /** Solo para convocados: se muestra bajo el nombre. */
  response?: CallupResponse | null
}

function FichaBody({ name, isCaptain = false, role, response }: FichaBase) {
  return (
    <>
      <span aria-hidden="true" className="pzcv-ficha__disc" data-role={role ?? 'fuera'} data-captain={isCaptain ? 'true' : undefined}>
        {teamInitials(name)}
      </span>
      <span className="pzcv-ficha__name">
        {name}
        {isCaptain ? ' (C)' : ''}
      </span>
      {role !== null ? (
        <span className="pzcv-ficha__resp" data-response={response ?? 'none'}>
          {responseLabel(response ?? null)}
        </span>
      ) : null}
    </>
  )
}

function fichaLabel({ name, isCaptain = false, role, response }: FichaBase): string {
  const who = isCaptain ? `${name}, capitán` : name
  const where = role === null ? 'no convocado' : ROLE_LABELS[role].toLowerCase()
  return role === null ? `${who}, ${where}` : `${who}, ${where}, ${responseLabel(response ?? null).toLowerCase()}`
}

/** Ficha de solo lectura (convocatoria cerrada o vista del jugador). */
export function FichaFija(props: FichaBase) {
  return (
    <div className="pzcv-ficha" data-static="true" role="group" aria-label={fichaLabel(props)}>
      <FichaBody {...props} />
    </div>
  )
}

/**
 * Ficha del capitán: tocarla abre el menú "Titular / Banca / Quitar" (alternativa accesible al
 * arrastre, SPEC). Base UI da el patrón WAI-ARIA de menú: flechas, Escape y foco de vuelta.
 */
export function FichaMovible(props: FichaBase & { disabled?: boolean; onPlace: (target: Placement) => void }) {
  const { role, onPlace, disabled = false } = props
  const options: { target: Placement; label: string }[] = [
    { target: 'titular', label: 'Titular' },
    { target: 'banca', label: 'Banca' },
  ]
  if (role !== null) options.push({ target: null, label: 'Quitar de la convocatoria' })
  return (
    <Menu.Root>
      <Menu.Trigger className="pzcv-ficha" disabled={disabled} aria-label={`${fichaLabel(props)}. Mover`}>
        <FichaBody {...props} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className="pz-app pzcv-menu-pos" sideOffset={6}>
          <Menu.Popup className="pzcv-menu" aria-label={`Mover a ${props.name}`}>
            <p className="pzcv-menu__title" aria-hidden="true">
              Mover a {props.name}
            </p>
            {options.map((option) => {
              const current = option.target === role
              return (
                <Menu.Item
                  key={option.label}
                  className="pzcv-menu__item"
                  disabled={current}
                  onClick={() => onPlace(option.target)}
                >
                  {option.label}
                  {current ? <span>(ahora)</span> : null}
                </Menu.Item>
              )
            })}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
