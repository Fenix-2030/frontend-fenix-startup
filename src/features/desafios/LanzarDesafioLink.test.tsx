import { render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { LAUNCH_LABEL, LanzarDesafioLink, NO_TEAM_LABEL } from './LanzarDesafioLink'

function renderLink(props: Partial<Parameters<typeof LanzarDesafioLink>[0]> = {}) {
  const ref = createRef<HTMLAnchorElement>()
  render(
    <MemoryRouter>
      <LanzarDesafioLink ref={ref} to="/partidos/nuevo" {...props} />
    </MemoryRouter>,
  )
  return ref
}

describe('LanzarDesafioLink (SCRUM-211)', () => {
  it('por defecto dice "Lanzar desafío", lleva al flujo y expone el ref', () => {
    const ref = renderLink()
    const link = screen.getByRole('link', { name: LAUNCH_LABEL })
    expect(link).toHaveAttribute('href', '/partidos/nuevo')
    expect(link).toHaveClass('pzd-launch')
    expect(link).not.toHaveAttribute('data-variant')
    expect(ref.current).toBe(link)
    // El banderín es decorativo: no entra en el nombre accesible.
    expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('acepta otra etiqueta, destino y clases del contenedor', () => {
    renderLink({
      to: '/partidos/nuevo?teamId=t-1&dia=2026-11-21',
      label: 'Lanzar desafío para el sábado',
      className: 'pzc-dock__primary',
    })
    const link = screen.getByRole('link', { name: 'Lanzar desafío para el sábado' })
    expect(link).toHaveAttribute('href', '/partidos/nuevo?teamId=t-1&dia=2026-11-21')
    expect(link).toHaveClass('pzd-launch', 'pzc-dock__primary')
  })

  it('sin equipo: "Primero arma tu equipo" lleva a crear equipo y no abre el flujo', () => {
    const ref = renderLink({ noTeam: true, label: 'Lanzar desafío para el sábado' })
    const link = screen.getByRole('link', { name: NO_TEAM_LABEL })
    expect(link).toHaveAttribute('href', '/teams/new')
    expect(link).toHaveAttribute('data-variant', 'sin-equipo')
    expect(link.querySelector('svg')).toBeNull()
    expect(ref.current).toBe(link)
    expect(screen.queryByRole('link', { name: /Lanzar desafío/ })).not.toBeInTheDocument()
  })
})
