import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Stepper } from './Stepper'

const STEPS = ['Nombre y deportes', 'Ubicación', 'Fotos', 'Confirmar'] as const

describe('Stepper', () => {
  it('expone todas las etiquetas a lectores de pantalla y marca el paso actual', () => {
    render(<Stepper steps={STEPS} current={1} />)

    const nav = screen.getByRole('navigation', { name: 'Progreso del formulario' })
    const items = within(nav).getAllByRole('listitem')
    expect(items).toHaveLength(4)
    STEPS.forEach((label, index) => expect(items[index]).toHaveTextContent(label))
    expect(items[1]).toHaveAttribute('aria-current', 'step')
    expect(items[0]).not.toHaveAttribute('aria-current')
  })

  it('las etiquetas son solo para lectores de pantalla (no desbordan la tarjeta)', () => {
    render(<Stepper steps={STEPS} current={0} />)

    expect(screen.getByText('Confirmar')).toHaveClass('sr-only')
  })

  it('muestra el check en los pasos completados y el número en los pendientes', () => {
    render(<Stepper steps={STEPS} current={2} />)

    const items = screen.getAllByRole('listitem')
    expect(items[0].querySelector('svg')).not.toBeNull()
    expect(items[1].querySelector('svg')).not.toBeNull()
    expect(items[2]).toHaveTextContent('3')
    expect(items[3]).toHaveTextContent('4')
  })

  it('agrega "(completado)" para lectores de pantalla solo en los pasos completados', () => {
    render(<Stepper steps={STEPS} current={2} />)

    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Nombre y deportes (completado)')
    expect(items[1]).toHaveTextContent('Ubicación (completado)')
    expect(items[2]).not.toHaveTextContent('(completado)')
    expect(items[3]).not.toHaveTextContent('(completado)')
  })
})
