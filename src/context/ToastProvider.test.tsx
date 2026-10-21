import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from './ToastProvider'
import { useToast } from './toast-context'

function Trigger({ message }: { message: string }) {
  const { showToast } = useToast()
  return <button onClick={() => showToast(message)}>Mostrar</button>
}

describe('ToastProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('muestra el toast con role=status y lo oculta tras el timeout', () => {
    render(
      <ToastProvider>
        <Trigger message="Cancha registrada" />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByRole('status')).toHaveTextContent('Cancha registrada')

    act(() => {
      vi.advanceTimersByTime(4000)
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('useToast fuera del provider lanza error', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(() => render(<Trigger message="x" />)).toThrow('useToast debe usarse dentro de <ToastProvider>')
    spy.mockRestore()
  })
})
