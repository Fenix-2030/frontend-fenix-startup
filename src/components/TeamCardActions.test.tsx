import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TeamCardActions } from './TeamCardActions'

function renderActions(onDelete = () => undefined) {
  return render(<TeamCardActions teamName="Los Pumas" onDelete={onDelete} />)
}

describe('TeamCardActions', () => {
  it('el kebab anuncia el equipo y arranca cerrado (WAI-ARIA menu button)', () => {
    renderActions()

    const kebab = screen.getByRole('button', { name: 'Opciones de Los Pumas' })
    expect(kebab).toHaveAttribute('aria-haspopup', 'menu')
    expect(kebab).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('al abrir, el foco pasa al primer menuitem y el menú se anuncia', async () => {
    const user = userEvent.setup()
    renderActions()

    const kebab = screen.getByRole('button', { name: 'Opciones de Los Pumas' })
    await user.click(kebab)

    expect(kebab).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('menu', { name: 'Acciones de Los Pumas' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Eliminar equipo' })).toHaveFocus()
  })

  it('elegir "Eliminar equipo" cierra el menú, devuelve el foco al kebab e invoca onDelete', async () => {
    const user = userEvent.setup()
    const onDelete = vi.fn()
    renderActions(onDelete)

    const kebab = screen.getByRole('button', { name: 'Opciones de Los Pumas' })
    await user.click(kebab)
    await user.click(screen.getByRole('menuitem', { name: 'Eliminar equipo' }))

    expect(onDelete).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    // El modal que abra el padre registra este foco y lo restaura al cerrarse.
    expect(kebab).toHaveFocus()
  })

  it('Escape cierra el menú y devuelve el foco al kebab', async () => {
    const user = userEvent.setup()
    renderActions()

    const kebab = screen.getByRole('button', { name: 'Opciones de Los Pumas' })
    await user.click(kebab)
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(kebab).toHaveFocus()
    expect(kebab).toHaveAttribute('aria-expanded', 'false')
  })

  it('Tab cierra el menú y el kebab queda cerrado', async () => {
    const user = userEvent.setup()
    renderActions()

    const kebab = screen.getByRole('button', { name: 'Opciones de Los Pumas' })
    await user.click(kebab)
    await user.tab()

    // El Tab sigue su curso natural (como en MemberActions): lo que se asegura es que el menú
    // se desmonta y el kebab vuelve a anunciarse cerrado.
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(kebab).toHaveAttribute('aria-expanded', 'false')
  })

  it('un clic fuera cierra el menú sin mover el foco', async () => {
    const user = userEvent.setup()
    renderActions()

    await user.click(screen.getByRole('button', { name: 'Opciones de Los Pumas' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()

    await user.click(document.body)

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })
})
