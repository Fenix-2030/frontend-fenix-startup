import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MemberActions } from './MemberActions'

const SELF_TOOLTIP = 'No puedes cambiarte ni quitarte a ti mismo'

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

  it.each(['Hacer capitán', 'Quitar'])(
    'D2 mobile kebab: al elegir "%s" el foco vuelve al kebab antes de invocar la acción',
    async (item) => {
      const user = userEvent.setup()
      let focusedOnAction: Element | null = null
      const capture = () => {
        focusedOnAction = document.activeElement
        return undefined
      }
      renderActions(false, capture, capture)

      const kebab = screen.getByRole('button', { name: 'Opciones de Bob' })
      await user.click(kebab)
      await user.click(screen.getByRole('menuitem', { name: item }))

      // El modal que abre el padre captura este elemento para restaurar el foco.
      expect(focusedOnAction).toBe(kebab)
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
      expect(kebab).toHaveFocus()
    },
  )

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

  describe('menú kebab (WAI-ARIA menu button)', () => {
    async function openMenu(isSelf = false) {
      const user = userEvent.setup()
      renderActions(isSelf)
      const toggle = screen.getByRole('button', { name: 'Opciones de Bob' })
      await user.click(toggle)
      return { user, toggle }
    }

    it('al abrir, el foco pasa al primer menuitem', async () => {
      await openMenu()
      expect(screen.getByRole('menuitem', { name: 'Hacer capitán' })).toHaveFocus()
    })

    it('las flechas funcionan de inmediato y hacen wrap', async () => {
      const { user } = await openMenu()
      await user.keyboard('{ArrowDown}')
      expect(screen.getByRole('menuitem', { name: 'Quitar' })).toHaveFocus()
      await user.keyboard('{ArrowDown}')
      expect(screen.getByRole('menuitem', { name: 'Hacer capitán' })).toHaveFocus()
      await user.keyboard('{ArrowUp}')
      expect(screen.getByRole('menuitem', { name: 'Quitar' })).toHaveFocus()
    })

    it('Home/End van al primero y al último', async () => {
      const { user } = await openMenu()
      await user.keyboard('{End}')
      expect(screen.getByRole('menuitem', { name: 'Quitar' })).toHaveFocus()
      await user.keyboard('{Home}')
      expect(screen.getByRole('menuitem', { name: 'Hacer capitán' })).toHaveFocus()
    })

    it('Escape cierra y devuelve el foco al kebab', async () => {
      const { user, toggle } = await openMenu()
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
      expect(toggle).toHaveFocus()
    })

    it('Tab cierra el menú', async () => {
      const { user } = await openMenu()
      await user.tab()
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    })

    it('isSelf: sin items habilitados el foco va al menú y no se rompe', async () => {
      const { user } = await openMenu(true)
      expect(screen.getByRole('menu')).toHaveFocus()
      await user.keyboard('{ArrowDown}{End}')
      expect(screen.getByRole('menu')).toHaveFocus()
    })
  })
})
