import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MemberActions } from './MemberActions'

const SELF_TOOLTIP = 'No podés cambiarte ni quitarte a vos mismo'

function renderActions(isSelf = false, onPromote = () => undefined, onRemove = () => undefined) {
  return render(
    <MemberActions memberName="Bob" isSelf={isSelf} onPromote={onPromote} onRemove={onRemove} />,
  )
}

describe('MemberActions', () => {
  it('desktop inline: Hacer capitán y Quitar disparan los callbacks', async () => {
    const user = userEvent.setup()
    const onPromote = vi.fn()
    const onRemove = vi.fn()
    renderActions(false, onPromote, onRemove)

    await user.click(screen.getByRole('button', { name: 'Hacer capitán' }))
    expect(onPromote).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Quitar' }))
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it('para el propio capitán (isSelf) los controles quedan deshabilitados con tooltip', () => {
    renderActions(true)

    const promote = screen.getByRole('button', { name: 'Hacer capitán' })
    const remove = screen.getByRole('button', { name: 'Quitar' })
    expect(promote).toBeDisabled()
    expect(remove).toBeDisabled()
    expect(screen.getAllByTitle(SELF_TOOLTIP).length).toBeGreaterThan(0)
  })

  it('mobile kebab: abre el menú y los menuitems disparan los callbacks', async () => {
    const user = userEvent.setup()
    const onPromote = vi.fn()
    const onRemove = vi.fn()
    renderActions(false, onPromote, onRemove)

    const kebab = screen.getByRole('button', { name: 'Opciones de Bob' })
    expect(kebab).toHaveAttribute('aria-haspopup', 'menu')
    expect(kebab).toHaveAttribute('aria-expanded', 'false')

    await user.click(kebab)
    expect(kebab).toHaveAttribute('aria-expanded', 'true')

    await user.click(screen.getByRole('menuitem', { name: 'Hacer capitán' }))
    expect(onPromote).toHaveBeenCalledTimes(1)
  })

  it('mobile kebab: menuitems deshabilitados para el propio capitán', async () => {
    const user = userEvent.setup()
    renderActions(true)

    await user.click(screen.getByRole('button', { name: 'Opciones de Bob' }))

    expect(screen.getByRole('menuitem', { name: 'Hacer capitán' })).toBeDisabled()
    expect(screen.getByRole('menuitem', { name: 'Quitar' })).toBeDisabled()
  })

  it('S5 mobile kebab: flechas ciclan entre menuitems y Escape cierra devolviendo el foco', async () => {
    const user = userEvent.setup()
    renderActions(false)

    const kebab = screen.getByRole('button', { name: 'Opciones de Bob' })
    await user.click(kebab)

    const promote = screen.getByRole('menuitem', { name: 'Hacer capitán' })
    const remove = screen.getByRole('menuitem', { name: 'Quitar' })
    promote.focus()

    await user.keyboard('{ArrowDown}')
    expect(remove).toHaveFocus()

    await user.keyboard('{ArrowDown}')
    expect(promote).toHaveFocus()

    await user.keyboard('{ArrowUp}')
    expect(remove).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(kebab).toHaveFocus()
  })
})
