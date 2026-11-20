import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Spinner } from './Spinner'

function ring(label: string): Element {
  const ringEl = screen.getByRole('status', { name: label }).querySelector('span[aria-hidden="true"]')
  if (ringEl === null) throw new Error('sin anillo')
  return ringEl
}

describe('Spinner (SCRUM-151)', () => {
  it('por default (losa) mantiene los colores Multicancha y la forma de siempre (AC-2, AC-3)', () => {
    render(<Spinner />)
    const status = screen.getByRole('status', { name: 'Cargando' })
    expect(status).toHaveClass('flex', 'justify-center', 'py-10')
    expect(status).not.toHaveClass('pz-app')
    expect(ring('Cargando')).toHaveClass('h-9', 'w-9', 'animate-spin', 'rounded-full', 'border-3', 'border-borde', 'border-t-cancha')
  })

  it('tone="losa" explícito es igual al default (AC-2)', () => {
    const { container: explicit } = render(<Spinner label="A" tone="losa" />)
    const { container: byDefault } = render(<Spinner label="A" />)
    expect(explicit.innerHTML).toBe(byDefault.innerHTML)
  })

  it('tone="pizarra": pista --pz-gris, arco --pz-texto y alcance .pz-app, mismo tamaño y animación (AC-1, AC-3)', () => {
    render(<Spinner label="Cargando sesión" tone="pizarra" />)
    const status = screen.getByRole('status', { name: 'Cargando sesión' })
    expect(status).toHaveClass('pz-app', 'flex', 'justify-center', 'py-10')
    const r = ring('Cargando sesión')
    expect(r).toHaveClass('h-9', 'w-9', 'animate-spin', 'rounded-full', 'border-3', 'border-(--pz-gris)', 'border-t-(--pz-texto)')
    expect(r).not.toHaveClass('border-borde')
    expect(r).not.toHaveClass('border-t-cancha')
  })
})
