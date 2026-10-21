import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TeamAvatar } from './TeamAvatar'

describe('TeamAvatar', () => {
  it('sin logo: inicial del nombre sobre el color del deporte (futbol verde)', () => {
    const { container } = render(<TeamAvatar name="Los Pumas" sport="futbol" />)
    expect(screen.getByText('L')).toBeInTheDocument()
    expect(container.firstElementChild?.className).toContain('bg-green-600')
    expect(container.firstElementChild?.className).toContain('h-12')
    expect(container.firstElementChild?.className).toContain('w-12')
  })

  it('usa naranja para basquetbol y gris para otro', () => {
    const { rerender, container } = render(<TeamAvatar name="Rápidos" sport="basquetbol" />)
    expect(container.firstElementChild?.className).toContain('bg-orange-500')
    rerender(<TeamAvatar name="Amigos" sport="otro" />)
    expect(container.firstElementChild?.className).toContain('bg-gray-500')
  })

  it('con logoUrl renderiza la imagen con alt descriptivo', () => {
    render(<TeamAvatar name="Los Pumas" sport="futbol" logoUrl="https://cdn.example/logo.png" />)
    expect(screen.getByRole('img', { name: 'Logo de Los Pumas' })).toHaveAttribute(
      'src',
      'https://cdn.example/logo.png',
    )
  })

  it('nombre vacío cae en "?"', () => {
    render(<TeamAvatar name="   " sport="futbol" />)
    expect(screen.getByText('?')).toBeInTheDocument()
  })

  it('S6: nombre con emoji inicial no parte surrogate pairs', () => {
    render(<TeamAvatar name="⚽ Estrellas" sport="futbol" />)
    expect(screen.getByText('⚽')).toBeInTheDocument()
  })
})
