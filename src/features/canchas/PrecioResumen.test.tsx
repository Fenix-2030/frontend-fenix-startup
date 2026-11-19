import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PrecioResumen } from './PrecioResumen'

describe('PrecioResumen (SCRUM-223): lo que ve el capitán', () => {
  it('con formato: total de 90 min y cuota entre 14 jugadores, con montos chilenos', () => {
    const { container } = render(<PrecioResumen perHour={25000} format="f7" />)

    expect(container).toHaveTextContent('Partido de 90 min: $37.500')
    expect(container).toHaveTextContent('Entre 14 jugadores: $2.679 cada uno')
    expect(screen.getByText('$37.500').tagName).toBe('STRONG')
    expect(screen.getByText('$2.679').tagName).toBe('STRONG')
  })

  it.each([
    ['f5', 'Entre 10 jugadores: $3.750 cada uno'],
    ['f11', 'Entre 22 jugadores: $1.705 cada uno'],
  ] as const)('formato %s: %s', (format, line) => {
    const { container } = render(<PrecioResumen perHour={25000} format={format} />)
    expect(container).toHaveTextContent(line)
  })

  it('sin formato no hay cuota por jugador', () => {
    const { container } = render(<PrecioResumen perHour={25000} format={null} />)

    expect(container).toHaveTextContent('Partido de 90 min: $37.500')
    expect(container).not.toHaveTextContent('jugadores')
    expect(container).not.toHaveTextContent('cada uno')
  })

  it('muestra el detalle solo si existe', () => {
    const { container, rerender } = render(<PrecioResumen perHour={25000} format="f7" note="Incluye petos y balón" />)
    expect(screen.getByText('Incluye petos y balón')).toBeInTheDocument()

    rerender(<PrecioResumen perHour={25000} format="f7" note={null} />)
    expect(container.querySelector('.pzq-note')).toBeNull()
    rerender(<PrecioResumen perHour={25000} format="f7" note="" />)
    expect(container.querySelector('.pzq-note')).toBeNull()
  })
})
