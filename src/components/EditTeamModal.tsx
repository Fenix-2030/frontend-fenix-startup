import { Modal } from './Modal'
import { TeamForm } from './TeamForm'
import type { TeamFormValues } from './TeamForm'
import { updateTeam } from '../services/teams'
import type { TeamDetail } from '../services/teams'

export interface EditTeamModalProps {
  accessToken: string
  team: TeamDetail
  onClose: () => void
  /** Se invoca con el TeamDetail de la respuesta 200 (el detalle se actualiza al instante). */
  onSaved: (detail: TeamDetail) => void
}

/** Modal del capitán: editar nombre/deporte/logo (PATCH parcial, contrato SCRUM-15). */
export function EditTeamModal({ accessToken, team, onClose, onSaved }: EditTeamModalProps) {
  async function handleSubmit(values: TeamFormValues) {
    const detail = await updateTeam(accessToken, team.id, values)
    onSaved(detail)
    onClose()
  }

  return (
    <Modal title="Editar equipo" onClose={onClose}>
      <TeamForm
        initialValues={{ name: team.name, sport: team.sport, logoUrl: team.logoUrl ?? '' }}
        onSubmit={handleSubmit}
        submitLabel="Guardar cambios"
        submittingLabel="Guardando…"
        fallbackError="No pudimos guardar los cambios. Reintentá en unos minutos."
        onCancel={onClose}
      />
    </Modal>
  )
}
