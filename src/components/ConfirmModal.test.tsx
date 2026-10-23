import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ConfirmModal } from './ConfirmModal'

describe('ConfirmModal', () => {
  it('muestra el mensaje y dispara onConfirm / onCancel', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(
      <ConfirmModal
        title="Eliminar equipo"
        message="El equipo se archivará y no aparecerá en tu lista."
        confirmLabel="Eliminar"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    )

    expect(screen.getByText('El equipo se archivará y no aparecerá en tu lista.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onCancel).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Eliminar' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('danger usa estilos rojos', () => {
    render(
      <ConfirmModal
        title="Quitar"
        message="¿Quitar a Bob?"
        confirmLabel="Quitar"
        danger
        onConfirm={() => undefined}
        onCancel={() => undefined}
      />,
    )
    expect(screen.getByRole('button', { name: 'Quitar' }).className).toContain('bg-red-600')
  })

  it('busy deshabilita ambos botones y muestra Procesando…', () => {
    render(
      <ConfirmModal
        title="Transferir capitanía"
        message="El capitán actual pasará a jugador."
        confirmLabel="Transferir"
        busy
        onConfirm={() => undefined}
        onCancel={() => undefined}
      />,
    )
    expect(screen.getByRole('button', { name: 'Procesando…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled()
  })

  it('S2 busy: Escape, overlay y ✕ NO descartan el modal con la mutación en curso', async () => {
    const user = userEvent.setup()
    const onCancel = vi.fn()
    render(
      <ConfirmModal
        title="Eliminar equipo"
        message="El equipo se archivará y no aparecerá en tu lista."
        confirmLabel="Eliminar"
        busy
        onConfirm={() => undefined}
        onCancel={onCancel}
      />,
    )

    await user.keyboard('{Escape}')
    expect(onCancel).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('dialog').parentElement as HTMLElement)
    expect(onCancel).not.toHaveBeenCalled()

    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeDisabled()
  })

  it('cancelLabel personaliza el botón de descarte (default "Cancelar")', async () => {
    const onCancel = vi.fn()
    render(
      <ConfirmModal
        title="Cancelar partido"
        message="Es definitivo"
        confirmLabel="Cancelar partido"
        cancelLabel="Volver"
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Volver' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})
