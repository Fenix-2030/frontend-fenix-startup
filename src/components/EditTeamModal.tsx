import { Modal } from './Modal'
import { TeamForm } from './TeamForm'
import type { TeamFormValues } from './TeamForm'
import { sameComunaIds } from '../services/comunas'
import { updateTeam } from '../services/teams'
import type { TeamDetail, UpdateTeamPayload } from '../services/teams'

export interface EditTeamModalProps {
  accessToken: string
  team: TeamDetail
  onClose: () => void
  /** Se invoca con el TeamDetail de la respuesta 200 (el detalle se actualiza al instante). */
  onSaved: (detail: TeamDetail) => void
}

/**
 * Modal del capitán: editar nombre/deporte/logo/comunas (PATCH, contrato SCRUM-15/45).
 * `comunaIds` viaja solo si cambiaron (reemplaza las del equipo).
 */
export function EditTeamModal({ accessToken, team, onClose, onSaved }: EditTeamModalProps) {
  const initialComunaIds = team.comunas.map((comuna) => comuna.id)

  async function handleSubmit(values: TeamFormValues) {
    const payload: UpdateTeamPayload = { name: values.name, sport: values.sport, logoUrl: values.logoUrl }
    if (!sameComunaIds(initialComunaIds, values.comunaIds)) {
      payload.comunaIds = values.comunaIds
    }
    const detail = await updateTeam(accessToken, team.id, payload)
    onSaved(detail)
    onClose()
  }

  return (
    <Modal title="Editar equipo" onClose={onClose}>
      <TeamForm
        initialValues={{
          name: team.name,
          sport: team.sport,
          logoUrl: team.logoUrl ?? '',
          comunaIds: initialComunaIds,
        }}
        knownComunas={team.comunas}
        comunasRequired={initialComunaIds.length > 0}
        onSubmit={handleSubmit}
        submitLabel="Guardar cambios"
        submittingLabel="Guardando…"
        fallbackError="No pudimos guardar los cambios. Intenta de nuevo en unos minutos."
        onCancel={onClose}
      />
    </Modal>
  )
}
