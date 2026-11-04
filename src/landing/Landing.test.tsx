import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DemoBoundary, Landing } from './Landing'

function renderLanding() {
  return render(
    <MemoryRouter>
      <Landing />
    </MemoryRouter>,
  )
}

function events(name: string) {
  return (window.dataLayer ?? []).filter((e) => !('length' in e) && (e as Record<string, unknown>).event === name)
}

beforeEach(() => {
  window.dataLayer = []
})

describe('Landing pública (SCRUM-53 · SCRUM-67 · SCRUM-84 · SCRUM-72)', () => {
  it('abre con el hero "Pizarra" (SCRUM-67) y su titular', () => {
    renderLanding()
    expect(screen.getByRole('heading', { level: 1 })).toHaveAccessibleName('Arma tu equipo. Consigue partido.')
    expect(screen.getByRole('region', { name: 'Presentación de Fénix' })).toBeInTheDocument()
  })

  it('una sola narrativa: hero → (demo) → cierre → pie, sin "Cómo funciona" ni la tarjeta de ejemplo (SCRUM-84 AC-1)', () => {
    const { container } = renderLanding()
    const hero = screen.getByRole('region', { name: 'Presentación de Fénix' })
    const cierre = screen.getByRole('region', { name: 'Tu próximo amistoso parte con un equipo.' })
    const pie = screen.getByRole('contentinfo')
    expect(cierre).toHaveAttribute('id', 'empezar')
    // Orden en el documento.
    expect(hero.compareDocumentPosition(cierre) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(cierre.compareDocumentPosition(pie) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByText(/Del grupo de WhatsApp/)).toBeNull()
    expect(screen.queryByText('Cada partido en una tarjeta clara')).toBeNull()
    expect(screen.queryByRole('article', { name: 'Partido de ejemplo' })).toBeNull()
    expect(container.querySelector('#como-funciona')).toBeNull()
  })

  it('SCRUM-72: la demo "Arma tu equipo" va entre el hero y el cierre, en carga diferida', async () => {
    renderLanding()
    // Chunk diferido: en el runner de CI cargado el import puede pasar de 1 s.
    const demo = await screen.findByRole('region', { name: 'Pruébalo: arma tu equipo.' }, { timeout: 10_000 })
    const hero = screen.getByRole('region', { name: 'Presentación de Fénix' })
    const cierre = screen.getByRole('region', { name: 'Tu próximo amistoso parte con un equipo.' })
    expect(hero.compareDocumentPosition(demo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(demo.compareDocumentPosition(cierre) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // El hueco reservado (demoSlot.css) contiene la sección: la carga no desplaza el cierre.
    expect(screen.getByTestId('demo-slot')).toHaveClass('pz-demo-slot')
    expect(screen.getByTestId('demo-slot')).toContainElement(demo)
  })

  it('SCRUM-72: lejos del viewport la demo no se pide, pero su hueco ya está reservado', () => {
    const observe = vi.fn()
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe = observe
        disconnect() {}
        unobserve() {}
        takeRecords() {
          return []
        }
      },
    )
    try {
      renderLanding()
      expect(observe).toHaveBeenCalled()
      expect(screen.getByTestId('demo-slot')).toBeEmptyDOMElement()
      expect(screen.queryByRole('region', { name: 'Pruébalo: arma tu equipo.' })).toBeNull()
      // El resto de la landing está completo.
      expect(screen.getByRole('region', { name: 'Tu próximo amistoso parte con un equipo.' })).toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('SCRUM-72: si el chunk de la demo falla, la landing sigue en pie (sin la demo)', () => {
    function Broken(): never {
      throw new Error('ChunkLoadError')
    }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    render(
      <MemoryRouter>
        <p>hero</p>
        <DemoBoundary>
          <Broken />
        </DemoBoundary>
        <p>cierre</p>
      </MemoryRouter>,
    )
    expect(screen.getByText('hero')).toBeInTheDocument()
    expect(screen.getByText('cierre')).toBeInTheDocument()
    spy.mockRestore()
  })

  it('"Saltar intro" lleva al cierre (SCRUM-84 AC-2)', () => {
    renderLanding()
    const skips = screen.getAllByRole('link', { name: 'Saltar intro' })
    expect(skips.length).toBeGreaterThan(0)
    for (const link of skips) expect(link).toHaveAttribute('href', '#empezar')
    expect(document.getElementById('empezar')).not.toBeNull()
  })

  it('el cierre usa la identidad y los CTA del hero (SCRUM-84 AC-3)', () => {
    renderLanding()
    const cierre = screen.getByRole('region', { name: 'Tu próximo amistoso parte con un equipo.' })
    expect(cierre).toHaveClass('pz')
    const crear = within(cierre).getByRole('link', { name: 'Crear cuenta' })
    const login = within(cierre).getByRole('link', { name: 'Ya tengo cuenta' })
    expect(crear).toHaveAttribute('href', '/registro')
    expect(crear).toHaveClass('pz-cta', 'pz-cta--primary')
    expect(login).toHaveAttribute('href', '/login')
    expect(login).toHaveClass('pz-cta', 'pz-cta--secondary')
  })

  it('el pie solo trae lo que no está justo arriba: ingresar (SCRUM-84, UX #8)', () => {
    renderLanding()
    const pie = screen.getByRole('contentinfo')
    expect(pie).toHaveClass('pz')
    expect(within(pie).getByText('FÉNIX')).toBeInTheDocument()
    expect(within(pie).getByRole('link', { name: 'Inicia sesión' })).toHaveAttribute('href', '/login')
    expect(within(pie).queryByRole('link', { name: 'Crear cuenta' })).toBeNull()
    expect(within(pie).queryByRole('link', { name: 'Cómo funciona' })).toBeNull()
  })

  it('mide los CTA del cierre con placement "cierre" (SCRUM-84 AC-4)', async () => {
    const user = userEvent.setup()
    renderLanding()
    const cierre = screen.getByRole('region', { name: 'Tu próximo amistoso parte con un equipo.' })
    for (const name of ['Crear cuenta', 'Ya tengo cuenta']) {
      const link = within(cierre).getByRole('link', { name })
      link.addEventListener('click', (e) => e.preventDefault())
      await user.click(link)
    }
    expect(events('cta_crear_cuenta')).toEqual([{ event: 'cta_crear_cuenta', location: 'landing', placement: 'cierre' }])
    expect(events('cta_login')).toEqual([{ event: 'cta_login', location: 'landing', placement: 'cierre' }])
  })

  it('todos los CTA llevan a registro y login de la app', () => {
    renderLanding()
    for (const link of screen.getAllByRole('link', { name: 'Crear cuenta' })) expect(link).toHaveAttribute('href', '/registro')
    for (const link of [
      ...screen.getAllByRole('link', { name: 'Inicia sesión' }),
      ...screen.getAllByRole('link', { name: 'Ya tengo cuenta' }),
    ]) {
      expect(link).toHaveAttribute('href', '/login')
    }
  })
})
