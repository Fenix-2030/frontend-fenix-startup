import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../services/api'
import { updateTeam } from '../services/teams'
import { makeTeamDetail } from '../test/teams-fixtures'
import { EditTeamModal } from './EditTeamModal'

vi.mock('../context/auth-context', () => ({
  useAuth: () => ({ logout: vi.fn() }),
}))
vi.mock('../services/teams', () => ({ updateTeam: vi.fn() }))

function setup() {
  const onSaved = vi.fn()
  const onClose = vi.fn()
  render(
    <EditTeamModal
      accessToken="t"
      team={makeTeamDetail({ logoUrl: 'https://x.test/a.png' })}
      onClose={onClose}
      onSaved={onSaved}
    />,
  )
  return { onSaved, onClose, user: userEvent.setup() }
}

describe('EditTeamModal', () => {
  beforeEach(() => vi.clearAllMocks())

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
})
