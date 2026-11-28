import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LoadingSkeleton } from './LoadingSkeleton'

describe('LoadingSkeleton', () => {
  it('announces loading and hides decorative list placeholders from assistive technology', () => {
    render(<LoadingSkeleton label="Cargando tus equipos" layout="list" />)

    const status = screen.getByRole('status', { name: 'Cargando tus equipos' })
    expect(status).toHaveAttribute('aria-busy', 'true')
    expect(status.querySelectorAll('.app-loading__card')).toHaveLength(3)
    expect(status.querySelector('.app-loading__content')).toHaveAttribute('aria-hidden', 'true')
  })

  it('renders a responsive calendar-shaped placeholder for availability loads', () => {
    const { container } = render(<LoadingSkeleton label="Cargando disponibilidad" layout="calendar" />)

    expect(screen.getByRole('status', { name: 'Cargando disponibilidad' })).toBeInTheDocument()
    expect(container.querySelectorAll('.app-loading__calendar-row')).toHaveLength(5)
    expect(container.querySelectorAll('.app-skeleton--slot')).toHaveLength(15)
  })
})
