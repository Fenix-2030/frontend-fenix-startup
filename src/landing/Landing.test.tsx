import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { Landing } from './Landing'

function renderLanding() {
  return render(
    <MemoryRouter>
      <Landing />
    </MemoryRouter>,
  )
}

describe('Landing pública (SCRUM-53)', () => {
  it('abre con el hero "Pizarra" (SCRUM-67) y su titular', () => {
    renderLanding()
    expect(screen.getByRole('heading', { level: 1 })).toHaveAccessibleName('Arma tu equipo. Consigue partido.')
    expect(screen.getByRole('region', { name: 'Presentación de Fénix' })).toBeInTheDocument()
  })

  it('tiene las secciones principales con sus títulos', () => {
    renderLanding()
    expect(screen.getByRole('heading', { level: 2, name: 'Del grupo de WhatsApp a un partido confirmado' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Cada partido en una tarjeta clara' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Tu próximo amistoso parte con un equipo' })).toBeInTheDocument()
    const howItWorks = screen.getByRole('region', { name: 'Del grupo de WhatsApp a un partido confirmado' })
    expect(within(howItWorks).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Arma tu equipo',
      'Encuentra cancha',
      'Propón el partido',
    ])
  })

  it('los CTA llevan a registro y login de la app; "Cómo funciona" y "Saltar intro" bajan a su sección', () => {
    renderLanding()
    const crear = screen.getAllByRole('link', { name: 'Crear cuenta' })
    expect(crear.length).toBeGreaterThanOrEqual(2)
    for (const link of crear) expect(link).toHaveAttribute('href', '/registro')
    for (const link of [
      ...screen.getAllByRole('link', { name: 'Inicia sesión' }),
      ...screen.getAllByRole('link', { name: 'Ya tengo cuenta' }),
    ]) {
      expect(link).toHaveAttribute('href', '/login')
    }
    for (const link of [
      ...screen.getAllByRole('link', { name: 'Cómo funciona' }),
      ...screen.getAllByRole('link', { name: 'Saltar intro' }),
    ]) {
      expect(link).toHaveAttribute('href', '#como-funciona')
    }
    expect(document.getElementById('como-funciona')).not.toBeNull()
  })

  it('la tarjeta de ejemplo pasa de Propuesto a Confirmado y se puede repetir', async () => {
    const user = userEvent.setup()
    renderLanding()
    const card = screen.getByRole('article', { name: 'Partido de ejemplo' })
    expect(within(card).getByText('Propuesto')).toBeInTheDocument()
    const replay = screen.getByRole('button', { name: 'Ver de nuevo' })
    expect(replay).toBeDisabled()

    await waitFor(() => expect(within(card).getByText('Confirmado')).toBeInTheDocument(), { timeout: 3000 })
    expect(within(card).getByText(/Partido confirmado/)).toBeInTheDocument()
    expect(replay).toBeEnabled()

    await user.click(replay)
    await waitFor(() => expect(within(card).getByText('Propuesto')).toBeInTheDocument())
    await waitFor(() => expect(within(card).getByText('Confirmado')).toBeInTheDocument(), { timeout: 3000 })
  })

  it('los botones de muestra de la tarjeta no son controles reales', () => {
    renderLanding()
    const card = screen.getByRole('article', { name: 'Partido de ejemplo' })
    expect(within(card).queryByRole('button')).not.toBeInTheDocument()
  })
})
