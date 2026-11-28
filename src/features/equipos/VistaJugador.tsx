import type { RefObject } from 'react'
import { Link } from 'react-router-dom'
import { LoadingSkeleton } from '../../components/LoadingSkeleton'
import { matchDetailPath, teamFormationPath } from '../../constants/routes'
import type { TeamDetail } from '../../services/teams'
import { teamInitials } from '../desafios/bandeja'
import { matchLine } from '../muro/muroText'
import { AVAILABILITY_PATH, callupPath, orderedMembers, rivalName, shortName } from './panel'
import { ErrorRetry, Iniciales, JuegaEn, SectionTitle } from './piezas'
import { CALLUP_ROLE_LABELS, responseText } from './teamCallup'
import type { MyCallup } from './teamCallup'
import { summarizeMyAvailability } from './teamAvailability'
import type { TeamPanelData } from './useTeamPanelData'

export interface VistaJugadorProps {
  detail: TeamDetail
  data: TeamPanelData
  membersHeadingRef: RefObject<HTMLHeadingElement>
}

/**
 * SCRUM-230 · Detalle de equipo visto por un jugador (artboard `Equipo-Jugador`): su próximo
 * partido con su convocatoria, su disponibilidad, la plantilla SIN correos y "Juega en".
 * Sin acciones de gestión.
 */
export function VistaJugador({ detail, data, membersHeadingRef }: VistaJugadorProps) {
  const members = orderedMembers(detail.members)
  return (
    <div className="pzt-stack">
      <ProximoPartido detail={detail} data={data} />
      <MiDisponibilidad data={data} />

      <section aria-labelledby="pzt-plantilla" className="pzt-plantilla">
        <SectionTitle id="pzt-plantilla" headingRef={membersHeadingRef}>
          Plantilla
        </SectionTitle>
        <ul className="pzt-fichas">
          {members.map((member) => (
            <li key={member.userId}>
              <Iniciales member={member} initials={teamInitials(member.user.name)} size="lg" />
              <span className="pzt-fichas__name">
                {shortName(member.user.name)}
                {member.role === 'capitan' ? (
                  <>
                    <span aria-hidden="true"> (C)</span>
                    <span className="pzc-sr">, capitán</span>
                  </>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        <p className="pzt-muted">Solo el capitán ve los correos y puede agregar o quitar jugadores.</p>
        <Link to={teamFormationPath(detail.id)} className="pzt-btn">
          Ver la formación
        </Link>
      </section>

      <JuegaEn comunas={detail.comunas ?? []} />
    </div>
  )
}

function ProximoPartido({ detail, data }: { detail: TeamDetail; data: TeamPanelData }) {
  const { matches, callup } = data
  const next = matches.status === 'ready' ? (matches.value.upcoming[0] ?? null) : null
  return (
    <section aria-labelledby="pzt-proximo" className="pzt-card">
      <SectionTitle id="pzt-proximo">Tu próximo partido</SectionTitle>
      {matches.status === 'loading' ? (
        <LoadingSkeleton label="Cargando tu próximo partido" layout="compact" />
      ) : null}
      {matches.status === 'error' ? <ErrorRetry text="No pudimos cargar tus partidos." onRetry={data.retryMatches} /> : null}
      {matches.status === 'ready' && next === null ? (
        <p className="pzt-empty">Tu equipo todavía no tiene partidos por jugar.</p>
      ) : null}
      {next ? (
        <>
          <p className="pzt-next__vs">vs {rivalName(next, detail.id)}</p>
          <p className="pzt-muted">{matchLine(next)}</p>
          {callup.status === 'ready' && callup.value?.mine ? (
            <>
              <p className="pzt-strong">Tu puesto: {CALLUP_ROLE_LABELS[callup.value.mine.role]}</p>
              <p className="pzt-next__answer" data-response={callup.value.mine.response ?? 'none'}>
                {responseText(callup.value.mine.response)}
              </p>
            </>
          ) : null}
          {callup.status === 'ready' && callup.value !== null && callup.value.mine === null ? (
            <p className="pzt-muted">Aún no estás en la convocatoria.</p>
          ) : null}
          <div className="pzt-links">
            <Link to={callupPath(next.id)} className="pzt-link">
              {callupLinkText(callup.status === 'ready' ? callup.value : null)}
            </Link>
            <Link to={matchDetailPath(next.id)} className="pzt-link">
              Ver partido
            </Link>
          </div>
        </>
      ) : null}
    </section>
  )
}

function callupLinkText(callup: MyCallup | null): string {
  if (callup === null || callup.mine === null || callup.closed) return 'Ver convocatoria'
  return callup.mine.response === null ? 'Responder convocatoria' : 'Cambiar mi respuesta'
}

function MiDisponibilidad({ data }: { data: TeamPanelData }) {
  const { myAvailability } = data
  const summary =
    myAvailability.status !== 'ready'
      ? null
      : myAvailability.value === null
        ? 'Cuéntale a tu equipo cuándo puedes jugar.'
        : summarizeMyAvailability(myAvailability.value)
  return (
    <section aria-labelledby="pzt-midispo" className="pzt-card pzt-card--line pzt-card--split">
      <div>
        <h2 id="pzt-midispo" className="pzt-title">
          Mi disponibilidad
        </h2>
        <p className="pzt-muted">{summary ?? 'Cargando…'}</p>
      </div>
      <Link to={AVAILABILITY_PATH} className="pzt-link" aria-label="Editar mi disponibilidad">
        Editar
      </Link>
    </section>
  )
}
