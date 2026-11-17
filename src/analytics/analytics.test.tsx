import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from './AppShell'
import { ConsentBanner, CookieSettingsButton } from './ConsentBanner'
import { applyDefaultConsent, readConsent, saveConsent } from './consent'
import { normalizePath, track, trackAuth } from './events'

const GTM = 'GTM-ABC1234'
const STORAGE_KEY = 'fenix.consent.v1'

/** Comandos gtag(...) que quedaron en el dataLayer, como arrays legibles. */
function gtagCommands(): unknown[][] {
  return (window.dataLayer ?? [])
    .filter((e) => Object.prototype.toString.call(e) === '[object Arguments]')
    .map((e) => Array.from(e as IArguments))
}

function events(): Record<string, unknown>[] {
  return (window.dataLayer ?? []).filter(
    (e): e is Record<string, unknown> => Object.prototype.toString.call(e) !== '[object Arguments]' && 'event' in e,
  )
}

beforeEach(() => {
  window.dataLayer = []
  window.localStorage.clear()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
  document.head.querySelectorAll('script[src*="googletagmanager"]').forEach((s) => s.remove())
})

describe('eventos (SCRUM-54)', () => {
  it.each([
    ['/', '/'],
    ['/teams/', '/teams'],
    ['/partidos/clx9a8b7c6d5e4f3g2h1', '/partidos/:id'],
    ['/venues/cm2abcdefghij12345/edit', '/venues/:id/edit'],
    ['/partidos/nuevo', '/partidos/nuevo'],
    // SCRUM-194: el token de la invitación nunca sale, aunque sea corto.
    ['/i/HB-7K2M', '/i/:token'],
    ['/i/HB-7K2M/', '/i/:token'],
  ])('normaliza %s → %s (ids fuera, para agrupar en GA4)', (input, expected) => {
    expect(normalizePath(input)).toBe(expected)
  })

  it('track empuja el evento con sus parámetros y nada más', () => {
    track({ name: 'create_team', params: { sport: 'futbol' } })
    track({ name: 'accept_match' })
    expect(events()).toEqual([{ event: 'create_team', sport: 'futbol' }, { event: 'accept_match' }])
  })

  it('trackAuth distingue alta de ingreso y nunca manda datos personales', () => {
    trackAuth('google', true)
    trackAuth('email', false)
    expect(events()).toEqual([
      { event: 'sign_up', method: 'google' },
      { event: 'login', method: 'email' },
    ])
    expect(JSON.stringify(window.dataLayer)).not.toMatch(/@|email":|nombre/)
  })
})

describe('consentimiento (Consent Mode v2)', () => {
  it('por defecto todo lo de medición y anuncios queda denied', () => {
    applyDefaultConsent()
    expect(gtagCommands()).toEqual([
      [
        'consent',
        'default',
        expect.objectContaining({
          analytics_storage: 'denied',
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
          security_storage: 'granted',
        }),
      ],
    ])
  })

  it('si ya había aceptado, el default va seguido de un update granted', () => {
    saveConsent('accepted')
    window.dataLayer = []
    applyDefaultConsent()
    expect(gtagCommands()[1]).toEqual(['consent', 'update', expect.objectContaining({ analytics_storage: 'granted', ad_storage: 'granted' })])
  })

  it('guardar la elección avisa a GTM y la recuerda; vence a los 12 meses', () => {
    saveConsent('rejected')
    expect(gtagCommands()).toEqual([['consent', 'update', expect.objectContaining({ analytics_storage: 'denied' })]])
    expect(events()).toEqual([{ event: 'consent_update', consent_choice: 'rejected' }])
    expect(readConsent()).toBe('rejected')
    expect(readConsent(Date.now() + 366 * 24 * 60 * 60 * 1000)).toBeNull()
  })

  it('valores guardados corruptos o sin almacenamiento disponible → vuelve a preguntar, sin romper', () => {
    window.localStorage.setItem(STORAGE_KEY, '{no es json')
    expect(readConsent()).toBeNull()
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ choice: 'quizas', at: new Date().toISOString() }))
    expect(readConsent()).toBeNull()
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('modo privado')
    })
    expect(() => saveConsent('accepted')).not.toThrow()
    spy.mockRestore()
  })
})

describe('carga de GTM', () => {
  async function freshGtm() {
    vi.resetModules()
    return import('./gtm')
  }

  it('sin VITE_GTM_ID no carga nada ni toca el dataLayer', async () => {
    vi.stubEnv('VITE_GTM_ID', '')
    const { initAnalytics, isAnalyticsEnabled } = await freshGtm()
    initAnalytics()
    expect(isAnalyticsEnabled()).toBe(false)
    expect(document.head.querySelector('script[src*="googletagmanager"]')).toBeNull()
    expect(window.dataLayer).toEqual([])
  })

  it('con un ID mal escrito tampoco carga', async () => {
    vi.stubEnv('VITE_GTM_ID', 'G-12345')
    const { initAnalytics } = await freshGtm()
    initAnalytics()
    expect(document.head.querySelector('script[src*="googletagmanager"]')).toBeNull()
  })

  it('con ID válido: primero el consentimiento denied, después gtm.js; una sola vez', async () => {
    vi.stubEnv('VITE_GTM_ID', ' gtm-abc1234 ')
    const { initAnalytics } = await freshGtm()
    initAnalytics()
    initAnalytics()

    const scripts = document.head.querySelectorAll('script[src*="googletagmanager"]')
    expect(scripts).toHaveLength(1)
    expect(scripts[0]).toHaveAttribute('src', `https://www.googletagmanager.com/gtm.js?id=${GTM}`)
    const layer = window.dataLayer ?? []
    expect(Array.from(layer[0] as IArguments).slice(0, 2)).toEqual(['consent', 'default'])
    expect(layer.findIndex((e) => (e as Record<string, unknown>).event === 'gtm.js')).toBeGreaterThan(0)
  })
})

describe('banner de cookies', () => {
  it('sin GTM configurado no aparece (no hay nada que consentir)', () => {
    vi.stubEnv('VITE_GTM_ID', '')
    render(<ConsentBanner />)
    expect(screen.queryByRole('region', { name: 'Cookies' })).not.toBeInTheDocument()
  })

  it('aparece la primera vez; Aceptar concede, lo recuerda y se cierra', async () => {
    vi.stubEnv('VITE_GTM_ID', GTM)
    const user = userEvent.setup()
    render(<ConsentBanner />)

    const banner = screen.getByRole('region', { name: 'Cookies' })
    expect(banner).toHaveTextContent('Solo se activan si aceptas')
    await user.click(screen.getByRole('button', { name: 'Aceptar' }))

    expect(screen.queryByRole('region', { name: 'Cookies' })).not.toBeInTheDocument()
    expect(readConsent()).toBe('accepted')
    expect(gtagCommands()).toContainEqual(['consent', 'update', expect.objectContaining({ ad_storage: 'granted' })])
  })

  it('Rechazar deja todo denied; "Preferencias de cookies" lo vuelve a abrir', async () => {
    vi.stubEnv('VITE_GTM_ID', GTM)
    const user = userEvent.setup()
    render(
      <>
        <ConsentBanner />
        <CookieSettingsButton />
      </>,
    )
    await user.click(screen.getByRole('button', { name: 'Rechazar' }))
    expect(readConsent()).toBe('rejected')
    expect(screen.queryByRole('region', { name: 'Cookies' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Preferencias de cookies' }))
    expect(screen.getByRole('region', { name: 'Cookies' })).toBeInTheDocument()
  })

  it('SCRUM-86 (AC-4): mientras está abierto reserva su alto al final de la página y lo publica en --fx-consent-h', async () => {
    vi.stubEnv('VITE_GTM_ID', GTM)
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: 172 } as DOMRect)
    const user = userEvent.setup()
    const { container } = render(
      <>
        <ConsentBanner />
        <CookieSettingsButton />
      </>,
    )
    const root = document.documentElement
    expect(root.style.getPropertyValue('--fx-consent-h')).toBe('172px')
    const spacer = container.querySelector<HTMLElement>('[data-consent-spacer]')
    expect(spacer).not.toBeNull()
    expect(spacer).toHaveAttribute('aria-hidden', 'true')
    expect(spacer?.style.height).toBe('var(--fx-consent-h, 0px)')

    // Al elegir se libera el espacio; la lógica de consentimiento no cambia.
    await user.click(screen.getByRole('button', { name: 'Rechazar' }))
    expect(readConsent()).toBe('rejected')
    expect(root.style.getPropertyValue('--fx-consent-h')).toBe('')
    expect(container.querySelector('[data-consent-spacer]')).toBeNull()

    // Si se vuelve a abrir, vuelve a reservarlo.
    await user.click(screen.getByRole('button', { name: 'Preferencias de cookies' }))
    expect(root.style.getPropertyValue('--fx-consent-h')).toBe('172px')
    rect.mockRestore()
  })

  it('si ya eligió antes no vuelve a aparecer', () => {
    vi.stubEnv('VITE_GTM_ID', GTM)
    saveConsent('accepted')
    render(<ConsentBanner />)
    expect(screen.queryByRole('region', { name: 'Cookies' })).not.toBeInTheDocument()
  })

  it('sin GTM tampoco hay enlace de preferencias', () => {
    vi.stubEnv('VITE_GTM_ID', '')
    render(<CookieSettingsButton />)
    expect(screen.queryByRole('button', { name: 'Preferencias de cookies' })).not.toBeInTheDocument()
  })
})

describe('page_view en la SPA', () => {
  it('cada cambio de ruta empuja un page_view con la ruta normalizada', async () => {
    const user = userEvent.setup()
    const router = createMemoryRouter(
      [
        {
          element: <AppShell />,
          children: [
            { path: '/', element: <Link to="/partidos/clx9a8b7c6d5e4f3g2h1">Ver partido</Link> },
            { path: '/partidos/:id', element: <p>Detalle</p> },
          ],
        },
      ],
      { initialEntries: ['/'] },
    )
    render(<RouterProvider router={router} />)

    await user.click(screen.getByRole('link', { name: 'Ver partido' }))
    await screen.findByText('Detalle')

    const views = events().filter((e) => e.event === 'page_view').map((e) => e.page_path)
    expect(views).toEqual(['/', '/partidos/:id'])
  })
})

describe('page_view con StrictMode', () => {
  it('no se cuenta doble al montar', async () => {
    const { StrictMode } = await import('react')
    const router = createMemoryRouter([{ element: <AppShell />, children: [{ path: '/', element: <p>Inicio</p> }] }], {
      initialEntries: ['/'],
    })
    render(
      <StrictMode>
        <RouterProvider router={router} />
      </StrictMode>,
    )
    await screen.findByText('Inicio')
    expect(events().filter((e) => e.event === 'page_view')).toHaveLength(1)
  })
})
