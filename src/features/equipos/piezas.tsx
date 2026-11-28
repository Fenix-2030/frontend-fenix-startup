import type { ReactNode, RefObject } from 'react'
import { Link } from 'react-router-dom'
import { LoadingSkeleton } from '../../components/LoadingSkeleton'
import { matchDetailPath, teamFormationPath, teamInvitePath } from '../../constants/routes'
import type { MatchSummary } from '../../services/matches'
import type { Comuna } from '../../services/comunas'
import type { MemberView } from '../../services/teams'
import { matchLine } from '../muro/muroText'
import { FORMAT_LABELS, MATCH_STATUS_TEXT, plural, rivalName } from './panel'
import type { PizarraModel, ReadinessStep } from './panel'
import { DAY_LONG, DAY_SHORT, SLOT_IDS, SLOT_LABELS, bestCell, cellCount } from './teamAvailability'
import type { TeamAvailability } from './teamAvailability'
import type { Loadable, TeamMatches } from './useTeamPanelData'

/** Encabezado de sección (eyebrow amarillo de los artboards). */
export function SectionTitle({
  id,
  children,
  tone = 'amarillo',
  headingRef,
}: {
  id: string
  children: ReactNode
  tone?: 'amarillo' | 'gris'
  headingRef?: RefObject<HTMLHeadingElement>
}) {
  return (
    <h2
      id={id}
      ref={headingRef}
      tabIndex={headingRef ? -1 : undefined}
      className="pzt-eyebrow"
      data-tone={tone}
    >
      {children}
    </h2>
  )
}

function CheckIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12l5 5L20 7" />
    </svg>
  )
}

/** "Listo para jugar": 4 pasos con su estado (texto oculto "hecho/pendiente" para lectores). */
export function ListoParaJugar({ steps }: { steps: readonly ReadinessStep[] }) {
  const done = steps.filter((step) => step.done).length
  return (
    <section aria-labelledby="pzt-listo" className="pzt-card pzt-area-listo">
      <div className="pzt-row">
        <SectionTitle id="pzt-listo">Listo para jugar</SectionTitle>
        <span className="pzt-strong">
          {done} de {steps.length}
        </span>
      </div>
      <div aria-hidden="true" className="pzt-progress">
        <span style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ul className="pzt-steps">
        {steps.map((step) => (
          <li key={step.id} data-done={step.done ? 'true' : 'false'}>
            <span aria-hidden="true" className="pzt-step-mark">
              {step.done ? <CheckIcon /> : null}
            </span>
            <span>
              {step.label} <span className="pzc-sr">{step.done ? '(hecho)' : '(pendiente)'}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Pizarra 2D: fichas de los miembros (decorativas: los nombres están en la plantilla) y cupos
 * libres como enlaces a "Suma a tu gente" (invitar por enlace). La descripción va en texto.
 */
export function Pizarra2D({
  model,
  teamId,
  canInvite,
}: {
  model: PizarraModel
  teamId: string
  canInvite: boolean
}) {
  return (
    <section aria-labelledby="pzt-pizarra" className="pzt-card">
      <div className="pzt-row">
        <SectionTitle id="pzt-pizarra">La pizarra</SectionTitle>
        <span className="pzt-pill">
          {model.placed} de {model.slots.length} cupos · {FORMAT_LABELS[model.format]}
        </span>
      </div>
      <p className="pzc-sr">{model.description}</p>
      <div className="pzt-field" data-format={model.format}>
        <svg aria-hidden="true" className="pzt-field__lines" viewBox="0 0 100 100" preserveAspectRatio="none">
          <rect x="2" y="2" width="96" height="96" rx="1.5" />
          <line x1="2" y1="50" x2="98" y2="50" />
          <ellipse cx="50" cy="50" rx="12" ry="11" />
          <rect x="30" y="2" width="40" height="15" />
          <rect x="30" y="83" width="40" height="15" />
        </svg>
        {model.slots.map((slot) =>
          slot.kind === 'player' ? (
            <span
              key={slot.member.userId}
              aria-hidden="true"
              className="pzt-ficha"
              data-captain={slot.member.role === 'capitan' ? 'true' : undefined}
              style={{ left: `${slot.left}%`, top: `${slot.top}%` }}
            >
              {slot.initials}
            </span>
          ) : canInvite ? (
            <Link
              key={`free-${slot.index}`}
              to={teamInvitePath(teamId)}
              className="pzt-cupo"
              aria-label={`Cupo libre ${slot.index} de ${model.free}: invitar por enlace`}
              style={{ left: `${slot.left}%`, top: `${slot.top}%` }}
            >
              <span aria-hidden="true">+</span>
            </Link>
          ) : (
            <span
              key={`free-${slot.index}`}
              aria-hidden="true"
              className="pzt-cupo"
              data-static="true"
              style={{ left: `${slot.left}%`, top: `${slot.top}%` }}
            >
              +
            </span>
          ),
        )}
      </div>
      {model.extra > 0 ? (
        <p className="pzt-muted">
          {plural(model.extra, 'jugador más', 'jugadores más')} en la plantilla: el formato define los titulares, no un tope.
        </p>
      ) : null}
      {canInvite && model.free > 0 ? <p className="pzt-muted">Toca un cupo libre para invitar a un jugador.</p> : null}
      <Link to={teamFormationPath(teamId)} className="pzt-btn">
        Táctica y formación
      </Link>
    </section>
  )
}

/** Sin formato (fútbol): texto neutro en lugar de la pizarra (AC5). */
export function PizarraSinFormato() {
  return (
    <section aria-labelledby="pzt-pizarra" className="pzt-card">
      <SectionTitle id="pzt-pizarra">La pizarra</SectionTitle>
      <p className="pzt-muted">
        Cuando el equipo tenga formato (Fútbol 5, 7 u 11) verás aquí sus cupos de titulares.
      </p>
    </section>
  )
}

/** Disponibilidad del equipo (AC3): conteo por día y franja. Solo se pinta si el endpoint respondió. */
export function DisponibilidadEquipo({ availability }: { availability: TeamAvailability }) {
  const best = bestCell(availability)
  return (
    <section aria-labelledby="pzt-dispo" className="pzt-card">
      <SectionTitle id="pzt-dispo">Disponibilidad del equipo</SectionTitle>
      <p className="pzt-muted">
        {availability.membersAnswered} de {plural(availability.membersTotal, 'miembro marcó', 'miembros marcaron')} cuándo
        pueden jugar.
      </p>
      {best ? (
        <p className="pzt-strong">
          Más gente: {DAY_LONG[best.day]} {SLOT_LABELS[best.slot].toLowerCase()} ({best.count})
        </p>
      ) : null}
      <div className="pzt-table-wrap">
        <table className="pzt-dispo">
          <caption className="pzc-sr">Jugadores disponibles por día y franja</caption>
          <thead>
            <tr>
              <td />
              {[1, 2, 3, 4, 5, 6, 7].map((day) => (
                <th key={day} scope="col">
                  <abbr title={DAY_LONG[day]}>{DAY_SHORT[day]}</abbr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SLOT_IDS.map((slot) => (
              <tr key={slot}>
                <th scope="row">{SLOT_LABELS[slot]}</th>
                {[1, 2, 3, 4, 5, 6, 7].map((day) => {
                  const count = cellCount(availability, day, slot)
                  return (
                    <td key={day} data-empty={count === 0 ? 'true' : undefined}>
                      {count}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="pzt-muted">Solo la ve tu equipo.</p>
    </section>
  )
}

/** Próximos partidos del equipo (capitán): carga, error con Reintentar, vacío y lista. */
export function ProximosPartidos({
  matches,
  teamId,
  onRetry,
}: {
  matches: Loadable<TeamMatches>
  teamId: string
  onRetry: () => void
}) {
  return (
    <section aria-labelledby="pzt-partidos" className="pzt-card">
      <SectionTitle id="pzt-partidos">Próximos partidos</SectionTitle>
      {matches.status === 'loading' ? <LoadingSkeleton label="Cargando partidos" layout="list" /> : null}
      {matches.status === 'error' ? <ErrorRetry text="No pudimos cargar los partidos." onRetry={onRetry} /> : null}
      {matches.status === 'ready' && matches.value.upcoming.length === 0 ? (
        <p className="pzt-empty">Aún no hay partidos. Desafía a un equipo de tu comuna.</p>
      ) : null}
      {matches.status === 'ready' && matches.value.upcoming.length > 0 ? (
        <ul className="pzt-matches">
          {matches.value.upcoming.slice(0, 3).map((match) => (
            <li key={match.id}>
              <MatchLink match={match} teamId={teamId} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

export function MatchLink({ match, teamId }: { match: MatchSummary; teamId: string }) {
  return (
    <Link to={matchDetailPath(match.id)} className="pzt-match">
      <span className="pzt-match__vs">vs {rivalName(match, teamId)}</span>
      <span className="pzt-match__meta">{matchLine(match)}</span>
      <span className="pzt-match__status" data-status={match.status}>
        {MATCH_STATUS_TEXT[match.status]}
      </span>
    </Link>
  )
}

export function ErrorRetry({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div role="alert" className="pzt-error">
      <p>{text}</p>
      <button type="button" className="pzt-btn" onClick={onRetry}>
        Reintentar
      </button>
    </div>
  )
}

/** "Juega en": comunas como chips; el capitán puede abrir la edición. */
export function JuegaEn({ comunas, onEdit }: { comunas: readonly Comuna[]; onEdit?: () => void }) {
  return (
    <section aria-labelledby="pzt-juega" className="pzt-card">
      <div className="pzt-row">
        <SectionTitle id="pzt-juega">Juega en</SectionTitle>
        {onEdit ? (
          <button type="button" className="pzt-link" aria-label="Editar comunas" onClick={onEdit}>
            Editar
          </button>
        ) : null}
      </div>
      {comunas.length > 0 ? (
        <ul aria-label="Comunas" className="pzt-chips">
          {comunas.map((comuna) => (
            <li key={comuna.id}>{comuna.nombre}</li>
          ))}
        </ul>
      ) : (
        <p className="pzt-muted">Aún no hay comunas definidas.</p>
      )}
    </section>
  )
}

/** Ficha redonda con iniciales (plantilla). */
export function Iniciales({ member, initials, size = 'md' }: { member: MemberView; initials: string; size?: 'md' | 'lg' }) {
  return (
    <span aria-hidden="true" className="pzt-avatar" data-size={size} data-captain={member.role === 'capitan' ? 'true' : undefined}>
      {initials}
    </span>
  )
}
