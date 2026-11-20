import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from './context/auth-context'
import type { AuthContextValue } from './context/auth-context'
import { ToastProvider } from './context/ToastProvider'
import { PROTECTED_ROUTES } from './router'
import { makeAccessToken } from './test/teams-fixtures'

/**
 * SCRUM-150 · El `tone` de la carga de sesión de cada ruta privada (router.tsx) tiene que ser
 * el fondo que pinta su pantalla al montarse: si no, al recargar hay un destello de otro color.
 * Itera la tabla exportada, así que una ruta nueva queda cubierta sin tocar este test.
 *   pizarra ⇔ la raíz de la pantalla lleva `.pz-app` (tokens Pizarra, fondo carbón)
 *   losa    ⇔ la raíz de la pantalla es un <main> con `bg-losa`
 */

/** Path concreto: cada `:param` pasa a un id de ejemplo. */
function concretePath(path: string): string {
  return path.replace(/:([A-Za-z]+)/g, (_match, name: string) => `${name}-1`)
}

function renderScreen(path: string, page: React.ReactElement): Element {
  const value: AuthContextValue = {
    user: { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' },
    accessToken: makeAccessToken(),
    status: 'ready',
    login: vi.fn(),
    register: vi.fn(),
    loginWithGoogle: vi.fn(),
    logout: vi.fn(),
    updateUser: vi.fn(),
  }
  const { container } = render(
    <ToastProvider>
      <AuthContext.Provider value={value}>
        <MemoryRouter initialEntries={[concretePath(path)]}>
          <Routes>
            <Route path={path} element={page} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </ToastProvider>,
  )
  const root = container.firstElementChild
  if (root === null) throw new Error(`${path}: la pantalla no pintó nada`)
  return root
}

describe('router · tono de la carga de sesión = fondo real de la pantalla (SCRUM-150)', () => {
  beforeEach(() => {
    // Toda llamada a la API queda pendiente: la pantalla se ve en el estado con el que monta.
    vi.stubEnv('VITE_API_URL', 'http://api.test')
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('la tabla de rutas privadas no está vacía', () => {
    expect(PROTECTED_ROUTES.length).toBeGreaterThan(0)
  })

  it.each(PROTECTED_ROUTES.map((r) => [r.path, r.tone, r.page] as const))(
    '%s (tone %s): el fondo de la pantalla coincide con el de la carga',
    (path, tone, page) => {
      const root = renderScreen(path, page)
      const pizarraRoot = root.classList.contains('pz-app')
      const losaRoot = root.tagName === 'MAIN' && root.classList.contains('bg-losa')
      const actual = pizarraRoot ? 'pizarra (.pz-app)' : losaRoot ? 'losa (main.bg-losa)' : `otro (<${root.tagName.toLowerCase()} class="${root.className}">)`

      expect(
        { ruta: path, pizarra: pizarraRoot, losa: losaRoot },
        `${path}: router.tsx declara tone '${tone}' pero la pantalla pinta ${actual}`,
      ).toEqual({ ruta: path, pizarra: tone === 'pizarra', losa: tone === 'losa' })
    },
  )
})
