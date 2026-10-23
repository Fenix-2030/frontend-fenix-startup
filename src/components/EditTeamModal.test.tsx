import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../services/api'
import { getComunas } from '../services/comunas'
import { updateTeam } from '../services/teams'
import type { TeamDetail } from '../services/teams'
import { COMUNAS_FIXTURE, NUNOA, PROVIDENCIA, findReadyCombobox, pickComuna } from '../test/comunas-fixtures'
import { makeTeamDetail } from '../test/teams-fixtures'
import { EditTeamModal } from './EditTeamModal'

vi.mock('../context/auth-context', () => ({
  useAuth: () => ({ logout: vi.fn() }),
}))
vi.mock('../services/teams', () => ({ updateTeam: vi.fn() }))

vi.mock('../services/comunas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/comunas')>()),
  getComunas: vi.fn(),
  getCachedComunas: vi.fn(() => null),
}))

function setup(team: TeamDetail = makeTeamDetail({ logoUrl: 'https://x.test/a.png' })) {
  const onSaved = vi.fn()
  const onClose = vi.fn()
  render(
    <EditTeamModal
      accessToken="t"
      team={team}
      onClose={onClose}
      onSaved={onSaved}
    />,
  )
  return { onSaved, onClose, user: userEvent.setup() }
}

describe('EditTeamModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
  })

  it('foco al primer campo con error al fallar el submit', async () => {
    const { user } = setup()
    await user.clear(screen.getByLabelText('Nombre del equipo'))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(screen.getByLabelText('Nombre del equipo')).toHaveFocus()
  })

  it('error 400 del backend enfoca el campo (ya rehabilitado)', async () => {
    vi.mocked(updateTeam).mockRejectedValue(
      new ApiError('x', 400, [{ field: 'logoUrl', message: 'Logo no permitido' }]),
    )
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await screen.findByText('Logo no permitido')
    await waitFor(() => expect(screen.getByLabelText('Logo del equipo (opcional)')).toHaveFocus())
  })

  it('vaciar el logo envía PATCH con logoUrl null y cierra', async () => {
    const detail = makeTeamDetail()
    vi.mocked(updateTeam).mockResolvedValue(detail)
    const { user, onSaved, onClose } = setup()
    await user.clear(screen.getByLabelText('Logo del equipo (opcional)'))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(updateTeam).toHaveBeenCalledWith(
      't',
      detail.id,
      expect.objectContaining({ logoUrl: null }),
    )
    expect(onSaved).toHaveBeenCalledWith(detail)
  })

  it('AC-D4: sin cambios en comunas el PATCH no incluye comunaIds', async () => {
    const team = makeTeamDetail({ comunas: [NUNOA] })
    vi.mocked(updateTeam).mockResolvedValue(team)
    const { user, onClose } = setup(team)
    await findReadyCombobox('Comunas del equipo')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(vi.mocked(updateTeam).mock.calls[0][2]).not.toHaveProperty('comunaIds')
  })

  it('AC-D4: el capitán reemplaza las comunas (PATCH con comunaIds)', async () => {
    const team = makeTeamDetail({ comunas: [NUNOA] })
    vi.mocked(updateTeam).mockResolvedValue({ ...team, comunas: [PROVIDENCIA] })
    const { user, onSaved } = setup(team)
    await findReadyCombobox('Comunas del equipo')
    await user.click(screen.getByRole('button', { name: 'Quitar Ñuñoa' }))
    await pickComuna(user, 'Comunas del equipo', 'provi', 'Providencia')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(updateTeam).toHaveBeenCalledWith('t', team.id, expect.objectContaining({ comunaIds: ['providencia'] }))
  })

  it('Escape con la lista de comunas abierta la cierra sin cerrar el modal', async () => {
    const { user, onClose } = setup()
    const combobox = await findReadyCombobox('Comunas del equipo')
    await user.click(combobox)
    expect(combobox).toHaveAttribute('aria-expanded', 'true')
    await user.keyboard('{Escape}')
    expect(combobox).toHaveAttribute('aria-expanded', 'false')
    expect(onClose).not.toHaveBeenCalled()
  })
})
