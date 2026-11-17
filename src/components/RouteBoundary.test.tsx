import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentType } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lazyPage } from '../lib/lazyPage'
import { RouteBoundary } from './RouteBoundary'
import { RouteLoading } from './RouteLoading'

/**
 * SCRUM-190 · Camino diferido de una ruta: fallback mientras baja el chunk (AC-4), error con
 * reintento si no baja (AC-5) y sin animación propia (AC-8). Cada test usa un `lazyPage` nuevo con
 * un `import()` controlado (las páginas reales del router ya vienen precargadas por el setup).
 */

function Pantalla() {
  return (
    <main className="pz-app">
      <h1>Pantalla cargada</h1>
    </main>
  )
}

/** `import()` controlado: cada llamada devuelve una promesa que el test resuelve o rechaza. */
function controlledImport() {
  const calls: { resolve: (c: ComponentType) => void; reject: (e: Error) => void }[] = []
  const load = vi.fn(
    () =>
      new Promise<ComponentType>((resolve, reject) => {
        calls.push({ resolve, reject })
      }),
  )
  return { load, calls }
}

/** jsdom reporta como "Uncaught" el error que React relanza hacia el boundary: es lo esperado aquí. */
function silenceExpectedError(event: ErrorEvent) {
  event.preventDefault()
}

describe('RouteBoundary · chunk de la ruta (SCRUM-190)', () => {
  beforeEach(() => {
    // React y el boundary registran el error del chunk en consola: es lo esperado en estos tests.
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    window.addEventListener('error', silenceExpectedError)
  })

  afterEach(() => {
    window.removeEventListener('error', silenceExpectedError)
    vi.restoreAllMocks()
  })

  it.each(['pizarra', 'losa'] as const)(
    'AC-4 · tone %s: mientras baja el chunk muestra la misma carga que la sesión y después la pantalla',
    async (tone) => {
      const { load, calls } = controlledImport()
      const Page = lazyPage(load)

      // La carga de sesión de RequireAuth, como referencia: el fallback tiene que ser idéntico.
      const { container: sesion } = render(<RouteLoading tone={tone} label="Cargando sesión" />)
      const sesionMain = sesion.querySelector('main')
      const { container } = render(
        <RouteBoundary tone={tone}>
          <Page />
        </RouteBoundary>,
      )

      const fallback = container.querySelector('main')
      expect(fallback).toHaveAttribute('data-tone', tone)
      expect(fallback).toHaveClass(tone === 'pizarra' ? 'bg-pizarra' : 'bg-losa')
      expect(fallback?.className).toBe(sesionMain?.className)
      const status = screen.getByRole('status', { name: 'Cargando pantalla' })
      expect(status.className).toBe(screen.getByRole('status', { name: 'Cargando sesión' }).className)
      expect(load).toHaveBeenCalledTimes(1)

      await act(async () => {
        calls[0].resolve(Pantalla)
      })

      expect(screen.getByRole('heading', { name: 'Pantalla cargada' })).toBeInTheDocument()
      expect(screen.queryByRole('status', { name: 'Cargando pantalla' })).not.toBeInTheDocument()
    },
  )

  it('AC-8 · el fallback no añade animación propia: solo el anillo del Spinner (se detiene con reduced-motion)', () => {
    const Page = lazyPage(controlledImport().load)
    const { container } = render(
      <RouteBoundary tone="pizarra">
        <Page />
      </RouteBoundary>,
    )

    const animated = [...container.querySelectorAll('*')].filter((el) => /\b(animate-|transition)/.test(el.className))
    expect(animated).toHaveLength(1)
    expect(animated[0]).toHaveClass('animate-spin')
    expect(animated[0]).toHaveAttribute('aria-hidden', 'true')
  })

  it.each(['pizarra', 'losa'] as const)(
    'AC-5 · tone %s: si el chunk no baja muestra error con "Reintentar" (no pantalla en blanco) y reintentar recarga la página',
    async (tone) => {
      const user = userEvent.setup()
      const reload = vi.fn()
      const { load, calls } = controlledImport()
      const Page = lazyPage(load)
      render(
        <RouteBoundary tone={tone} reload={reload}>
          <Page />
        </RouteBoundary>,
      )

      await act(async () => {
        calls[0].reject(new TypeError('Failed to fetch dynamically imported module'))
      })

      const main = screen.getByRole('main')
      expect(main).toHaveAttribute('data-tone', tone)
      expect(main).toHaveClass(tone === 'pizarra' ? 'bg-pizarra' : 'bg-losa')
      expect(screen.getByRole('heading', { name: 'No pudimos cargar esta pantalla' })).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent('Revisa tu conexión')
      expect(screen.queryByRole('status', { name: 'Cargando pantalla' })).not.toBeInTheDocument()

      // Chrome cachea el import() fallido (no lo vuelve a pedir): reintentar = recargar la página,
      // que además trae los chunks nuevos si el error vino de un deploy.
      await user.click(screen.getByRole('button', { name: 'Reintentar' }))
      expect(reload).toHaveBeenCalledTimes(1)
      expect(load).toHaveBeenCalledTimes(1)
    },
  )

  it('sin `reload` inyectado, Reintentar llama a window.location.reload', async () => {
    const user = userEvent.setup()
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    const Page = lazyPage(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')))
    render(
      <RouteBoundary tone="pizarra">
        <Page />
      </RouteBoundary>,
    )

    await user.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(reload).toHaveBeenCalledTimes(1)
    vi.unstubAllGlobals()
  })
  it.each([
    [true, 1],
    [false, 0],
  ] as const)('con DEV=%s el boundary registra el error del chunk en consola %i vez/veces (en producción no)', async (dev, calls) => {
    vi.stubEnv('DEV', dev)
    const errorSpy = vi.mocked(console.error) // eslint-disable-line no-console
    const Page = lazyPage(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')))
    render(
      <RouteBoundary tone="pizarra">
        <Page />
      </RouteBoundary>,
    )

    await screen.findByRole('button', { name: 'Reintentar' })
    expect(errorSpy.mock.calls.filter(([first]) => first === 'RouteBoundary')).toHaveLength(calls)
    vi.unstubAllEnvs()
  })
})
