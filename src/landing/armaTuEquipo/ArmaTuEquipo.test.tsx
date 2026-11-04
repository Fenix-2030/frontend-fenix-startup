import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ArmaTuEquipo from './ArmaTuEquipo'

function renderDemo(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ArmaTuEquipo />
    </MemoryRouter>,
  )
}

function events(name: string) {
  return (window.dataLayer ?? []).filter((e) => !('length' in e) && (e as Record<string, unknown>).event === name)
}

const section = () => screen.getByRole('region', { name: 'Pruébalo: arma tu equipo.' })

beforeEach(() => {
  window.dataLayer = []
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('SCRUM-72 · demo "1 · Arma tu equipo"', () => {
  it('estado inicial: campo de nombre listo, fútbol, solo tu ficha y el hito por delante', () => {
    renderDemo()
    expect(within(section()).getByText('1 · Arma tu equipo')).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre de tu equipo')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Fútbol' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(screen.getByRole('list', { name: 'Plantel de la demo' })).getAllByRole('listitem')).toHaveLength(1)
    expect(document.querySelector('.pz-demo__meter')).toHaveTextContent('1 jugador · Te faltan 4 para jugar 5 vs 5')
    expect(screen.getByRole('link', { name: 'Saltar demo' })).toHaveAttribute('href', '#empezar')
    expect(screen.queryByRole('link', { name: 'Crear cuenta y armar el mío' })).toBeNull()
    expect(events('demo_equipo_inicio')).toHaveLength(0)
  })

  it('AC-1: el escudo se arma en vivo con el nombre y el deporte redibuja la cancha', async () => {
    const user = userEvent.setup()
    const { container } = renderDemo()
    const shield = container.querySelector('.pz-demo__shield')
    expect(shield).toHaveTextContent('TE')
    await user.type(screen.getByLabelText('Nombre de tu equipo'), 'Halcones del Barrio')
    expect(shield).toHaveTextContent('HB')

    const futbolLines = container.querySelectorAll('.pz-demo__lines path').length
    await user.click(screen.getByRole('button', { name: 'Básquet' }))
    expect(screen.getByRole('button', { name: 'Básquet' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Fútbol' })).toHaveAttribute('aria-pressed', 'false')
    expect(container.querySelectorAll('.pz-demo__lines path').length).not.toBe(futbolLines)
    // Cancha y fichas son decorativas: el contenido va en texto real.
    expect(container.querySelector('.pz-demo__court')).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('.pz-demo__chips')).toHaveAttribute('aria-hidden', 'true')
  })

  it('AC-1: sumar jugadores llena los puestos; a las 5 fichas, pico, resumen y CTA final', async () => {
    const user = userEvent.setup()
    const { container } = renderDemo()
    await user.type(screen.getByLabelText('Nombre de tu equipo'), 'Los Pumas')
    for (let i = 0; i < 3; i++) await user.click(screen.getByRole('button', { name: '+ Sumar jugador' }))
    expect(container.querySelectorAll('.pz-demo__chip')).toHaveLength(4)
    expect(container.querySelectorAll('.pz-demo__slot')).toHaveLength(1)
    expect(container.querySelector('.pz-demo__meter')).toHaveTextContent('4 jugadores · Te falta 1 para jugar 5 vs 5')

    await user.click(screen.getByRole('button', { name: '+ Sumar jugador' }))
    expect(section()).toHaveAttribute('data-done')
    expect(container.querySelectorAll('.pz-demo__slot')).toHaveLength(0)
    expect(container.querySelector('.pz-demo__chip[data-captain]')).toHaveTextContent('TÚC')
    expect(screen.queryByRole('button', { name: '+ Sumar jugador' })).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('¡Ya tienen equipo! Fútbol, 5 jugadores.')

    const summary = screen.getByRole('heading', { level: 3, name: 'Los Pumas' })
    expect(summary).toHaveFocus()
    expect(screen.getByText('Esto fue una prueba. Tu equipo de verdad lo creas en un minuto.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Crear cuenta y armar el mío' })).toHaveAttribute('href', '/registro')
    expect(within(section()).getByRole('link', { name: 'Ya tengo cuenta' })).toHaveAttribute('href', '/login')
  })

  it('"Completar con ejemplo" llega al final en un gesto y "Probar de nuevo" reinicia', async () => {
    const user = userEvent.setup()
    renderDemo()
    await user.click(screen.getByRole('button', { name: 'Completar con ejemplo' }))
    expect(screen.getByRole('heading', { level: 3, name: 'Halcones del Barrio' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Probar de nuevo' }))
    expect(screen.getByLabelText('Nombre de tu equipo')).toHaveValue('')
    expect(screen.getByLabelText('Nombre de tu equipo')).toHaveFocus()
    expect(screen.getByRole('button', { name: '+ Sumar jugador' })).toBeInTheDocument()
  })

  it('AC-5: mide inicio y completada una vez, sin el nombre del equipo; CTA con placement "demo"', async () => {
    const user = userEvent.setup()
    renderDemo()
    await user.type(screen.getByLabelText('Nombre de tu equipo'), 'Secreto FC')
    await user.click(screen.getByRole('button', { name: 'Básquet' }))
    await user.click(screen.getByRole('button', { name: 'Completar con ejemplo' }))
    await user.click(screen.getByRole('button', { name: 'Probar de nuevo' }))
    await user.click(screen.getByRole('button', { name: 'Completar con ejemplo' }))

    expect(events('demo_equipo_inicio')).toEqual([{ event: 'demo_equipo_inicio' }])
    expect(events('demo_equipo_completada')).toEqual([{ event: 'demo_equipo_completada', sport: 'basket' }])
    expect(JSON.stringify(window.dataLayer)).not.toContain('Secreto')

    for (const name of ['Crear cuenta y armar el mío', 'Ya tengo cuenta']) {
      const link = within(section()).getByRole('link', { name })
      link.addEventListener('click', (e) => e.preventDefault())
      await user.click(link)
    }
    expect(events('cta_crear_cuenta')).toEqual([{ event: 'cta_crear_cuenta', location: 'landing', placement: 'demo' }])
    expect(events('cta_login')).toEqual([{ event: 'cta_login', location: 'landing', placement: 'demo' }])
  })

  it('aria-live sin spam: escribir el nombre no cambia el anuncio; sumar y cambiar deporte sí', async () => {
    const user = userEvent.setup()
    renderDemo()
    const status = screen.getByRole('status')
    const before = status.textContent
    await user.type(screen.getByLabelText('Nombre de tu equipo'), 'Halcones del Barrio')
    expect(status.textContent).toBe(before)
    expect(status).not.toHaveTextContent('Halcones')

    await user.click(screen.getByRole('button', { name: '+ Sumar jugador' }))
    expect(status).toHaveTextContent('Fútbol: 2 jugadores. Te faltan 3 para jugar 5 vs 5.')
    await user.click(within(section()).getByRole('button', { name: 'Básquet' }))
    expect(status).toHaveTextContent('Básquet: 2 jugadores.')
  })

  it('AC-2: la demo no hace requests', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const user = userEvent.setup()
    renderDemo()
    await user.type(screen.getByLabelText('Nombre de tu equipo'), 'Los Pumas')
    await user.click(screen.getByRole('button', { name: 'Completar con ejemplo' }))
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('AC-3: con ?reduced=1 se ve estática con el mismo contenido y las mismas acciones', async () => {
    const user = userEvent.setup()
    renderDemo('/?reduced=1')
    expect(section()).toHaveAttribute('data-static')
    await user.click(screen.getByRole('button', { name: 'Completar con ejemplo' }))
    expect(screen.getByRole('link', { name: 'Crear cuenta y armar el mío' })).toBeInTheDocument()
  })

  it('AC-3: con prefers-reduced-motion también es estática', () => {
    vi.stubGlobal(
      'matchMedia',
      (query: string) =>
        ({
          matches: query.includes('prefers-reduced-motion'),
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    )
    renderDemo()
    expect(section()).toHaveAttribute('data-static')
  })

  it('sin ?reduced ni preferencias, la versión es animada', () => {
    renderDemo()
    expect(section()).not.toHaveAttribute('data-static')
    expect(section()).toHaveAttribute('data-in')
  })
})
