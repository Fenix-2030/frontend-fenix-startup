import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState } from 'react'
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

  it('adapta el límite del modal al visual viewport cuando aparece el teclado', () => {
    const visualViewport = new EventTarget()
    let height = 600
    let offsetTop = 0
    Object.defineProperties(visualViewport, {
      height: { get: () => height },
      offsetTop: { get: () => offsetTop },
    })
    vi.stubGlobal('visualViewport', visualViewport)

    try {
      render(
        <Modal title="Editar equipo" onClose={() => undefined} adaptiveViewport>
          <input aria-label="Nombre del equipo" />
        </Modal>,
      )

      const viewport = screen.getByRole('dialog').parentElement as HTMLElement
      expect(viewport.style.getPropertyValue('--modal-viewport-height')).toBe('600px')

      height = 320
      offsetTop = 24
      visualViewport.dispatchEvent(new Event('resize'))

      expect(viewport.style.getPropertyValue('--modal-viewport-height')).toBe('320px')
      expect(viewport.style.getPropertyValue('--modal-viewport-offset-top')).toBe('24px')
    } finally {
      vi.unstubAllGlobals()
    }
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

  it('closeDisabled: Escape, overlay y ✕ NO cierran', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(
      <Modal title="Título" onClose={onClose} closeDisabled>
        <p>contenido</p>
      </Modal>,
    )

    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('dialog').parentElement as HTMLElement)
    expect(onClose).not.toHaveBeenCalled()

    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeDisabled()
  })

  it('Tab/Shift+Tab ciclan el foco dentro del diálogo (focus trap)', async () => {
    const user = userEvent.setup()
    render(
      <Modal title="Título" onClose={() => undefined}>
        <button type="button">Uno</button>
        <button type="button">Dos</button>
      </Modal>,
    )
    const dos = screen.getByRole('button', { name: 'Dos' })
    const cerrar = screen.getByRole('button', { name: 'Cerrar' })

    dos.focus()
    await user.keyboard('{Tab}')
    expect(cerrar).toHaveFocus()

    await user.keyboard('{Shift>}{Tab}{/Shift}')
    expect(dos).toHaveFocus()
  })

  it('restaura el foco al elemento previo al desmontar', () => {
    const { unmount } = render(
      <Modal title="Título" onClose={() => undefined}>
        <p>contenido</p>
      </Modal>,
    )
    expect(screen.getByRole('button', { name: 'Cerrar' })).toHaveFocus()

    unmount()

    expect(document.activeElement).toBe(document.body)
  })

  it('D2: si el disparador ya no está en el DOM, el foco va a returnFocusFallbackRef', () => {
    function Harness({ showTrigger, showModal }: { showTrigger: boolean; showModal: boolean }) {
      const fallback = useRef<HTMLHeadingElement>(null)
      return (
        <>
          <h2 ref={fallback} tabIndex={-1}>
            Destino
          </h2>
          {showTrigger ? <button type="button">Disparador</button> : null}
          {showModal ? (
            <Modal title="Título" onClose={() => undefined} returnFocusFallbackRef={fallback}>
              <p>contenido</p>
            </Modal>
          ) : null}
        </>
      )
    }
    const { rerender } = render(<Harness showTrigger showModal={false} />)
    screen.getByRole('button', { name: 'Disparador' }).focus()
    rerender(<Harness showTrigger showModal />)
    expect(screen.getByRole('button', { name: 'Cerrar' })).toHaveFocus()

    // Disparador y modal desaparecen en el mismo commit (p. ej. miembro quitado).
    rerender(<Harness showTrigger={false} showModal={false} />)

    expect(screen.getByRole('heading', { name: 'Destino' })).toHaveFocus()
  })

  it('D2: con el disparador aún montado, el fallback NO se usa', () => {
    function Harness({ showModal }: { showModal: boolean }) {
      const fallback = useRef<HTMLHeadingElement>(null)
      return (
        <>
          <h2 ref={fallback} tabIndex={-1}>
            Destino
          </h2>
          <button type="button">Disparador</button>
          {showModal ? (
            <Modal title="Título" onClose={() => undefined} returnFocusFallbackRef={fallback}>
              <p>contenido</p>
            </Modal>
          ) : null}
        </>
      )
    }
    const { rerender } = render(<Harness showModal={false} />)
    const trigger = screen.getByRole('button', { name: 'Disparador' })
    trigger.focus()
    rerender(<Harness showModal />)
    rerender(<Harness showModal={false} />)

    expect(trigger).toHaveFocus()
  })

  it('S4: re-render del padre con nueva onClose NO roba el foco del modal', async () => {
    const user = userEvent.setup()
    function Harness() {
      const [, force] = useState(0)
      return (
        <div>
          <button type="button" onClick={() => force((value) => value + 1)}>
            Re-render
          </button>
          <Modal title="Título" onClose={() => undefined}>
            <input aria-label="campo" />
          </Modal>
        </div>
      )
    }
    render(<Harness />)

    const input = screen.getByLabelText('campo')
    input.focus()
    // SCRUM-179: con el Dialog de Base UI el resto de la página queda aria-hidden mientras el
    // modal está abierto (aria-modal real); el botón exterior se busca por su texto.
    const rerender = screen.getByText('Re-render')
    await user.click(rerender)

    // El click mueve el foco al botón exterior; el re-render del padre NO debe
    // devolver el foco al botón Cerrar del modal (regresión S4).
    expect(rerender).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Cerrar' })).not.toHaveFocus()
  })

  it('busy (nada enfocable): Tab/Shift+Tab no sacan el foco del diálogo', async () => {
    const user = userEvent.setup()
    render(
      <div>
        <button type="button">Afuera</button>
        <Modal title="Título" onClose={() => undefined} closeDisabled>
          <button type="button" disabled>
            Guardar
          </button>
        </Modal>
      </div>,
    )
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('tabindex', '-1')
    expect(dialog).toHaveFocus()

    await user.tab()
    expect(dialog).toHaveFocus()
    await user.tab({ shift: true })
    expect(dialog).toHaveFocus()
  })

  it('busy: si el foco ya escapó al body, Tab lo devuelve al diálogo', async () => {
    const user = userEvent.setup()
    render(
      <Modal title="Título" onClose={() => undefined} closeDisabled>
        <p>contenido</p>
      </Modal>,
    )
    ;(document.activeElement as HTMLElement).blur()
    expect(document.body).toHaveFocus()

    await user.tab()

    expect(screen.getByRole('dialog')).toHaveFocus()
  })
})
