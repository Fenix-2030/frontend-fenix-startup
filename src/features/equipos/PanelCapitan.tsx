import type { RefObject } from 'react'
import { Link } from 'react-router-dom'
import { MemberActions } from '../../components/MemberActions'
import { ROLE_LABELS } from '../../constants/teams'
import { teamInvitePath } from '../../constants/routes'
import type { MemberView, TeamDetail } from '../../services/teams'
import { formatDate } from '../../utils/format'
import { teamInitials } from '../desafios/bandeja'
import { orderedMembers, pizarraModel, readinessSteps, teamFormat } from './panel'
import {
  DisponibilidadEquipo,
  Iniciales,
  JuegaEn,
  ListoParaJugar,
  Pizarra2D,
  PizarraSinFormato,
  ProximosPartidos,
  SectionTitle,
} from './piezas'
import type { TeamPanelData } from './useTeamPanelData'

export interface PanelCapitanProps {
  detail: TeamDetail
  myUserId: string | null
  data: TeamPanelData
  membersHeadingRef: RefObject<HTMLHeadingElement>
  onAdd: () => void
  onEdit: () => void
  onPromote: (member: MemberView) => void
  onRemove: (member: MemberView) => void
  onArchive: () => void
}

/**
 * SCRUM-230 · Panel del capitán (artboards `Gestion-Movil` y `B1 Gestion`): listo para jugar,
 * pizarra 2D, disponibilidad, próximos partidos, plantilla con acciones, "Juega en" y zona de
 * peligro. Con el equipo archivado se ve todo en solo lectura (sin acciones, como antes).
 */
export function PanelCapitan({
  detail,
  myUserId,
  data,
  membersHeadingRef,
  onAdd,
  onEdit,
  onPromote,
  onRemove,
  onArchive,
}: PanelCapitanProps) {
  const archived = detail.archived
  const format = teamFormat(detail)
  const hasMatch = data.matches.status === 'ready' ? data.matches.value.hasAny : null
  const steps = readinessSteps({ team: detail, hasMatch })
  const members = orderedMembers(detail.members)
  const availability = data.teamAvailability.status === 'ready' ? data.teamAvailability.value : null

  return (
    <div className="pzt-grid">
      <ListoParaJugar steps={steps} />

      <div className="pzt-col pzt-col--main">
        {format !== null ? (
          <Pizarra2D model={pizarraModel(format, detail.members)} teamId={detail.id} canInvite={!archived} />
        ) : detail.sport === 'futbol' ? (
          <PizarraSinFormato />
        ) : null}

        <section aria-labelledby="pzt-plantilla" className="pzt-plantilla">
          <div className="pzt-row pzt-row--wrap">
            <SectionTitle id="pzt-plantilla" headingRef={membersHeadingRef}>
              Plantilla
            </SectionTitle>
            {!archived ? (
              <div className="pzt-actions">
                <button type="button" className="pzt-btn" onClick={onAdd}>
                  Agregar jugador
                </button>
                <Link to={teamInvitePath(detail.id)} className="pzt-btn">
                  Invitar por enlace
                </Link>
              </div>
            ) : null}
          </div>
          {members.length <= 1 ? (
            <p className="pzt-muted">Todavía no hay otros miembros. Agrega jugadores para armar tu equipo.</p>
          ) : null}
          <ul className="pzt-paper pzt-roster">
            {members.map((member) => {
              const isSelf = myUserId !== null && member.user.id === myUserId
              return (
                <li key={member.userId}>
                  <Iniciales member={member} initials={teamInitials(member.user.name)} />
                  <div className="pzt-roster__info">
                    <p className="pzt-roster__name">{member.user.name}</p>
                    {member.user.email ? <p className="pzt-roster__sub">{member.user.email}</p> : null}
                    <p className="pzt-roster__sub">
                      <span className="pzt-role" data-role={member.role}>
                        {ROLE_LABELS[member.role]}
                      </span>{' '}
                      Se unió el {formatDate(member.joinedAt)}
                    </p>
                  </div>
                  {!archived ? (
                    <MemberActions
                      memberName={member.user.name}
                      isSelf={isSelf}
                      onPromote={() => onPromote(member)}
                      onRemove={() => onRemove(member)}
                    />
                  ) : null}
                </li>
              )
            })}
          </ul>
        </section>
      </div>

      <div className="pzt-col pzt-col--side">
        {availability ? <DisponibilidadEquipo availability={availability} /> : null}

        <ProximosPartidos matches={data.matches} teamId={detail.id} onRetry={data.retryMatches} />

        <JuegaEn comunas={detail.comunas ?? []} onEdit={archived ? undefined : onEdit} />

        {!archived ? (
          <section aria-labelledby="pzt-peligro" className="pzt-card pzt-card--line">
            <SectionTitle id="pzt-peligro" tone="gris">
              Zona de peligro
            </SectionTitle>
            <p className="pzt-muted">El equipo se archivará y dejará de aparecer en tu lista.</p>
            <button type="button" className="pzt-btn pzt-btn--danger" onClick={onArchive}>
              Eliminar equipo
            </button>
          </section>
        ) : null}
      </div>
    </div>
  )
}
