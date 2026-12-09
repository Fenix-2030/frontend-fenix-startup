import { Modal } from './Modal'
import { TeamForm } from './TeamForm'
import type { TeamFormValues } from './TeamForm'
import { toFootballFormat } from '../constants/formats'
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
 * Modal del capitán: editar nombre/deporte/formato/logo/comunas (PATCH, contrato SCRUM-15/45 y
 * gestión deportiva §1). `comunaIds` viaja solo si cambiaron (reemplaza las del equipo).
 *
 * SCRUM-221 · `format` viaja solo si el deporte es fútbol y el capitán eligió uno distinto al
 * guardado. Un equipo sin formato (anterior a SCRUM-215, o si el backend aún no lo devuelve) abre
 * sin tarjeta elegida: editar el nombre no le asigna un formato que nadie eligió. Si el deporte
 * deja de ser fútbol no se envía: el backend lo deja en `null`.
 */
export function EditTeamModal({ accessToken, team, onClose, onSaved }: EditTeamModalProps) {
  const initialComunaIds = team.comunas.map((comuna) => comuna.id)
  const initialFormat = team.sport === 'futbol' ? toFootballFormat(team.format) : null

  async function handleSubmit(values: TeamFormValues) {
    const payload: UpdateTeamPayload = { name: values.name, sport: values.sport, logoUrl: values.logoUrl }
    if (!sameComunaIds(initialComunaIds, values.comunaIds)) {
      payload.comunaIds = values.comunaIds
    }
    if (values.format !== null && values.format !== initialFormat) {
      payload.format = values.format
    }
    const detail = await updateTeam(accessToken, team.id, payload)
    onSaved(detail)
    onClose()
  }

  return (
    <Modal title="Editar equipo" onClose={onClose} adaptiveViewport>
      <TeamForm
        initialValues={{
          name: team.name,
          sport: team.sport,
          logoUrl: team.logoUrl ?? '',
          comunaIds: initialComunaIds,
          format: initialFormat,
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
