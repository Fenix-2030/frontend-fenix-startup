import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getComunas } from '../services/comunas'
import { COMUNAS_FIXTURE, findReadyCombobox } from '../test/comunas-fixtures'
import { ComunaPicker } from './ComunaPicker'
import { ConfirmModal } from './ConfirmModal'
import { Modal } from './Modal'

vi.mock('../services/comunas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/comunas')>()),
  getComunas: vi.fn(),
  getCachedComunas: vi.fn(() => null),
}))

/**
 * SCRUM-179 AC-4 · Modal y ConfirmModal sobre el Dialog de Base UI, recorridos como los usa una
 * pantalla: un disparador abre, el foco entra, Tab queda atrapado, Escape cierra y el foco vuelve.
 */
function ModalHarness({ onClose = () => undefined }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button type="button">Antes</button>
      <button type="button" onClick={() => setOpen(true)}>
        Editar equipo
      </button>
      {open ? (
        <Modal
          title="Editar equipo"
          onClose={() => {
            onClose()
            setOpen(false)
          }}
        >
          <label>
            Nombre
            <input />
          </label>
          <button type="button">Guardar</button>
        </Modal>
      ) : null}
    </div>
  )
}

function ConfirmHarness() {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Borrar publicación
      </button>
      {open ? (
        <ConfirmModal
          title="¿Borrar esta publicación?"
          message="Se borra para todos."
          confirmLabel="Borrar"
          cancelLabel="Volver"
          danger
          onConfirm={() => setOpen(false)}
          onCancel={() => setOpen(false)}
        />
      ) : null}
    </div>
  )
}

describe('SCRUM-179 AC-4 · accesibilidad de Modal sobre Base UI', () => {
  beforeEach(() => {
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
  })

  it('role=dialog + aria-modal con aria-labelledby al título', async () => {
    const user = userEvent.setup()
    render(<ModalHarness />)
    await user.click(screen.getByRole('button', { name: 'Editar equipo' }))

    const dialog = screen.getByRole('dialog', { name: 'Editar equipo' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    const titleId = dialog.getAttribute('aria-labelledby')
    expect(titleId).toBeTruthy()
    expect(document.getElementById(titleId as string)).toHaveTextContent('Editar equipo')
  })

  it('al abrir el foco entra al diálogo; Tab y Shift+Tab quedan atrapados', async () => {
    const user = userEvent.setup()
    render(<ModalHarness />)
    await user.click(screen.getByRole('button', { name: 'Editar equipo' }))
    const dialog = screen.getByRole('dialog')
    const cerrar = screen.getByRole('button', { name: 'Cerrar' })
    expect(cerrar).toHaveFocus()

    // Recorre más vueltas que elementos: el foco nunca sale del diálogo.
    for (let step = 0; step < 6; step += 1) {
      await user.tab()
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
    }
    for (let step = 0; step < 6; step += 1) {
      await user.tab({ shift: true })
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
    }
  })

  it('Escape cierra y el foco vuelve al disparador', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<ModalHarness onClose={onClose} />)
    const trigger = screen.getByRole('button', { name: 'Editar equipo' })
    await user.click(trigger)
    await user.type(screen.getByRole('textbox', { name: 'Nombre' }), 'Los Pumas')

    await user.keyboard('{Escape}')

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('cerrar con ✕ también devuelve el foco al disparador', async () => {
    const user = userEvent.setup()
    render(<ModalHarness />)
    const trigger = screen.getByRole('button', { name: 'Editar equipo' })
    await user.click(trigger)

    await user.click(screen.getByRole('button', { name: 'Cerrar' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('mientras está abierto el resto de la página queda fuera del árbol accesible', async () => {
    const user = userEvent.setup()
    render(<ModalHarness />)
    await user.click(screen.getByRole('button', { name: 'Editar equipo' }))

    expect(screen.queryByRole('button', { name: 'Antes' })).not.toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Antes' })).toBeInTheDocument()
  })

  it('ConfirmModal: role=dialog con nombre, foco entra, Escape cierra y el foco vuelve', async () => {
    const user = userEvent.setup()
    render(<ConfirmHarness />)
    const trigger = screen.getByRole('button', { name: 'Borrar publicación' })
    await user.click(trigger)

    const dialog = screen.getByRole('dialog', { name: '¿Borrar esta publicación?' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toContainElement(document.activeElement as HTMLElement)

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('SCRUM-136 AC3: con la variante Pizarra (Combobox de Base UI) el Escape tampoco cierra el modal', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    function PickerInModal() {
      const [value, setValue] = useState<string[]>([])
      return (
        <div className="pz-app">
          <Modal title="Editar equipo" onClose={onClose}>
            <ComunaPicker id="comunas" label="Comunas" value={value} onChange={setValue} variant="pizarra" />
          </Modal>
        </div>
      )
    }
    render(<PickerInModal />)
    const input = await findReadyCombobox('Comunas')
    input.focus()
    await user.keyboard('{ArrowDown}')
    // La lista vive dentro del diálogo (portal en el lugar): no queda inerte por el modal.
    expect(screen.getByRole('dialog')).toContainElement(screen.getByRole('listbox'))
    await user.keyboard('{Enter}{Escape}')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('el Escape de ComunaPicker (lista abierta o búsqueda) NO cierra el modal padre', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    function PickerInModal() {
      const [value, setValue] = useState<string[]>([])
      return (
        <Modal title="Editar equipo" onClose={onClose}>
          <ComunaPicker id="comunas" label="Comunas" value={value} onChange={setValue} />
        </Modal>
      )
    }
    render(<PickerInModal />)
    const input = await findReadyCombobox('Comunas')
    input.focus()

    // Lista abierta: Escape la cierra y el modal sigue.
    await user.keyboard('{ArrowDown}')
    expect(input).toHaveAttribute('aria-expanded', 'true')
    await user.keyboard('{Escape}')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(onClose).not.toHaveBeenCalled()

    // Búsqueda con texto: Escape la limpia y el modal sigue.
    await user.type(input, 'zzz')
    await user.keyboard('{Escape}')
    expect(input).toHaveValue('')
    expect(onClose).not.toHaveBeenCalled()

    // Con el picker en reposo, Escape ya es del modal.
    await user.keyboard('{Escape}')
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })
})
