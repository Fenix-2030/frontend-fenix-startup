import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Modal } from './Modal'

describe('Modal', () => {
  it('renderiza role=dialog con título accesible y contenido', () => {
    render(
      <Modal title="Agregar jugador" onClose={() => undefined}>
        <p>Contenido del modal</p>
      </Modal>,
    )
    const dialog = screen.getByRole('dialog', { name: 'Agregar jugador' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByText('Contenido del modal')).toBeInTheDocument()
  })

  it('Escape llama a onClose', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(
      <Modal title="Título" onClose={onClose}>
        <p>contenido</p>
      </Modal>,
    )

    await user.keyboard('{Escape}')

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('click en el overlay llama a onClose', () => {
    const onClose = vi.fn()
    render(
      <Modal title="Título" onClose={onClose}>
        <p>contenido</p>
      </Modal>,
    )
    const dialog = screen.getByRole('dialog')
    const overlay = dialog.parentElement as HTMLElement

    fireEvent.click(overlay)

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('click dentro del dialog NO cierra', () => {
    const onClose = vi.fn()
    render(
      <Modal title="Título" onClose={onClose}>
        <p>contenido</p>
      </Modal>,
    )

    fireEvent.click(screen.getByRole('dialog'))

    expect(onClose).not.toHaveBeenCalled()
  })

  it('el botón cerrar llama a onClose y tiene foco inicial', () => {
    const onClose = vi.fn()
    render(
      <Modal title="Título" onClose={onClose}>
        <p>contenido</p>
      </Modal>,
    )
    const closeButton = screen.getByRole('button', { name: 'Cerrar' })

    expect(closeButton).toHaveFocus()
    fireEvent.click(closeButton)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
