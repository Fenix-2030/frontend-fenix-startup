import { act, render } from '@testing-library/react'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PUBLIC_PAGES_SEO } from './constants/seo'
import { AuthContext } from './context/auth-context'
import type { AuthContextValue } from './context/auth-context'
import { ToastProvider } from './context/ToastProvider'
import { PROTECTED_ROUTES, routes } from './router'
import { makeAccessToken } from './test/teams-fixtures'

/**
 * SCRUM-186 · `noindex` en cada ruta con sesión y metadatos en cada ruta pública, con el router
 * real. Itera PROTECTED_ROUTES: una ruta privada nueva sin `noindex` hace fallar este test.
 */
const concretePath = (path: string) => path.replace(/:([A-Za-z]+)/g, (_m, name: string) => `${name}-1`)

function authValue(loggedIn: boolean): AuthContextValue {
  return {
    user: loggedIn ? { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' } : null,
    accessToken: loggedIn ? makeAccessToken() : null,
    status: 'ready',
    login: vi.fn(),
    register: vi.fn(),
    loginWithGoogle: vi.fn(),
    logout: vi.fn(),
    updateUser: vi.fn(),
  }
}

function mount(path: string, loggedIn: boolean) {
  const router = createMemoryRouter(routes, { initialEntries: [concretePath(path)] })
  render(
    <ToastProvider>
      <AuthContext.Provider value={authValue(loggedIn)}>
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </ToastProvider>,
  )
  return router
}

const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute('content') ?? null
const description = () => document.head.querySelector('meta[name="description"]')?.getAttribute('content') ?? null
const canonical = () => document.head.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null

describe('SEO por ruta (SCRUM-186)', () => {
  beforeEach(() => {
    document.head.innerHTML = ''
    vi.stubEnv('VITE_API_URL', 'http://api.test')
    vi.stubEnv('VITE_SITE_URL', 'https://fenix.example')
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it.each(PROTECTED_ROUTES.map((r) => [r.path] as const))('%s lleva noindex, nofollow', (path) => {
    mount(path, true)
    expect(robots()).toBe('noindex, nofollow')
  })

  it('al pasar de una ruta con sesión a una pública se quita el noindex', async () => {
    const router = mount('/profile', true)
    expect(robots()).toBe('noindex, nofollow')
    await act(async () => {
      await router.navigate('/registro')
    })
    expect(robots()).toBeNull()
    expect(description()).toBe(PUBLIC_PAGES_SEO[2].description)
  })

  it.each(PUBLIC_PAGES_SEO.map((p) => [p.path, p.title, p.description] as const))(
    '%s: título, descripción y canonical absoluto, sin noindex',
    (path, title, desc) => {
      mount(path, false)
      expect(document.title).toBe(title)
      expect(description()).toBe(desc)
      expect(canonical()).toBe(`https://fenix.example${path}`)
      expect(robots()).toBeNull()
    },
  )

  it('la landing trae Open Graph y Twitter Card', () => {
    mount('/', false)
    for (const sel of [
      'meta[property="og:title"]',
      'meta[property="og:description"]',
      'meta[property="og:type"]',
      'meta[property="og:url"]',
      'meta[property="og:image"]',
      'meta[name="twitter:card"]',
    ]) {
      expect(document.head.querySelector(sel), sel).not.toBeNull()
    }
  })
})
