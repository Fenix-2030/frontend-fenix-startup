import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../services/api'
import { TeamForm } from './TeamForm'

const logout = vi.fn()
vi.mock('../context/auth-context', () => ({
  useAuth: () => ({ logout }),
}))

function setup(onSubmit = vi.fn().mockResolvedValue(undefined), onCancel?: () => void) {
  render(
    <TeamForm
      initialValues={{ name: '', sport: 'futbol', logoUrl: '' }}
      onSubmit={onSubmit}
      submitLabel="Guardar"
      submittingLabel="Guardando…"
      fallbackError="Falló"
      onCancel={onCancel}
    />,
  )
  return { onSubmit, user: userEvent.setup() }
}

describe('TeamForm', () => {
  beforeEach(() => vi.clearAllMocks())

  it('foco al primer campo con error del cliente (nombre antes que logo)', async () => {
    const { user, onSubmit } = setup()
    await user.type(screen.getByLabelText('Logo del equipo (opcional)'), 'no-url')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByLabelText('Nombre del equipo')).toHaveFocus()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('foco al logo si solo el logo es inválido', async () => {
    const { user } = setup()
    await user.type(screen.getByLabelText('Nombre del equipo'), 'Pumas')
    await user.type(screen.getByLabelText('Logo del equipo (opcional)'), 'no-url')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByLabelText('Logo del equipo (opcional)')).toHaveFocus()
  })

  it('error 400 del backend: foco al primer campo con error ya rehabilitado', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValue(
        new ApiError('Datos inválidos', 400, [{ field: 'logoUrl', message: 'Logo no permitido' }]),
      )
    const { user } = setup(onSubmit)
    await user.type(screen.getByLabelText('Nombre del equipo'), 'Pumas')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Logo no permitido')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Logo del equipo (opcional)')).toHaveFocus())
  })

  it('no mueve el foco mientras se tipea con errores visibles', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByLabelText('Nombre del equipo')).toHaveFocus()

    await user.click(screen.getByLabelText('Logo del equipo (opcional)'))
    await user.type(screen.getByLabelText('Logo del equipo (opcional)'), 'abc')

    expect(screen.getByLabelText('Logo del equipo (opcional)')).toHaveFocus()
  })

  it('sin logo envía logoUrl null y valores recortados', async () => {
    const { user, onSubmit } = setup()
    await user.type(screen.getByLabelText('Nombre del equipo'), '  Pumas ')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Pumas',
      sport: 'futbol',
      logoUrl: null,
    })
  })

  it('error no-ApiError muestra el mensaje general; 401 cierra sesión', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockRejectedValueOnce(new ApiError('x', 401))
    const { user } = setup(onSubmit)
    await user.type(screen.getByLabelText('Nombre del equipo'), 'Pumas')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Falló')

    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
  })

  it('con onCancel muestra Cancelar', async () => {
    const onCancel = vi.fn()
    const { user } = setup(undefined, onCancel)
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})
