import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeMatchDetail, makeRival, makeVenue, rivalsPage, venuesPage } from '../test/matches-fixtures'
import { COMUNAS_FIXTURE } from '../test/comunas-fixtures'
import { makeTeamDetail, teamSummary } from '../test/teams-fixtures'

/**
 * SCRUM-190 (review, B4) · Piezas diferidas de /partidos/nuevo SIN la precarga de `setup.ts`.
 * `vi.resetModules()` da un router y un `lazyPieces` nuevos (sus chunks no bajaron) y `vi.doMock`
 * controla el `import()` de `ComunaPicker` y `ConfirmModal` (retenido, resuelto o rechazado):
 *  - panel "Agregar comunas": fallback LOCAL "Cargando comunas" con el formulario montado (no la
 *    pantalla completa "Cargando pantalla"), después el combobox;
 *  - "Retirar desafío": el modal aparece al resolverse su chunk y no se pinta nada mientras baja;
 *  - chunk rechazado (SCRUM-208): boundary LOCAL. El formulario o la pantalla "enviado" siguen
 *    montados, la pieza avisa del error y "Reintentar" vuelve a pedir el chunk.
 */
vi.setConfig({ testTimeout: 15_000 })

vi.mock('../services/comunas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/comunas')>()),
  getComunas: vi.fn(),
  getCachedComunas: vi.fn(() => null),
}))
vi.mock('../services/teams', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/teams')>()),
  listTeams: vi.fn(),
  // SCRUM-237: sin plantel cargado el flujo no tiene paso de convocatoria (vista normal).
  getTeam: vi.fn(() => new Promise(() => {})),
  updateTeam: vi.fn(),
  listRivals: vi.fn(),
}))
vi.mock('../services/venues', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/venues')>()),
  listVenues: vi.fn(),
  getVenue: vi.fn(),
  getVenueOccupancy: vi.fn(),
}))
vi.mock('../services/matches', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/matches')>()),
  listMatches: vi.fn(() => new Promise(() => {})),
  // Épica SCRUM-213: los datos de gestión se prueban en NewMatch.gestion.test.tsx; aquí no llegan
  // (el flujo se pinta como la vista normal).
  getHeadToHead: vi.fn(() => new Promise(() => {})),
  createMatch: vi.fn(),
  cancelMatch: vi.fn(),
}))
vi.mock('../services/availability', () => ({ getTeamAvailability: vi.fn(() => new Promise(() => {})) }))

const anaUser = { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' }
const NOW = new Date('2031-03-01T15:00:00.000Z')
const DAY = '2031-03-15'
const PICKER_MODULE = '../components/ComunaPicker'
const MODAL_MODULE = '../components/ConfirmModal'

type User = ReturnType<typeof userEvent.setup>

/** Chunk que el test libera cuando quiere; al liberarlo entrega el módulo REAL de la pieza. */
function heldChunk<T>(loadReal: () => Promise<T>) {
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  return {
    factory: async () => {
      await gate
      return loadReal()
    },
    release: () => release(),
  }
}

function silenceExpectedError(event: ErrorEvent) {
  event.preventDefault()
}

/** Todo el grafo de la app se importa DESPUÉS de resetModules: piezas sin bajar y mocks nuevos. */
async function renderNewMatch(opts: { teamHasComunas: boolean }) {
  const [{ routes }, { AuthContext }, { ToastProvider }, { createMemoryRouter, RouterProvider }] = await Promise.all([
    import('../router'),
    import('../context/auth-context'),
    import('../context/ToastProvider'),
    import('react-router-dom'),
  ])
  const comunas = await import('../services/comunas')
  const teams = await import('../services/teams')
  const venues = await import('../services/venues')
  const matches = await import('../services/matches')

  vi.mocked(comunas.getComunas).mockResolvedValue(COMUNAS_FIXTURE)
  vi.mocked(comunas.getCachedComunas).mockReturnValue(null)
  vi.mocked(teams.listTeams).mockResolvedValue([opts.teamHasComunas ? teamSummary : { ...teamSummary, comunas: [] }])
  vi.mocked(teams.listRivals).mockResolvedValue(
    opts.teamHasComunas
      ? rivalsPage([makeRival('team-2', 'Leones', 1)])
      : rivalsPage([], 0, 0, false),
  )
  vi.mocked(teams.updateTeam).mockResolvedValue(makeTeamDetail({ comunas: [{ id: 'macul', nombre: 'Macul' }] }))
  vi.mocked(venues.listVenues).mockResolvedValue(venuesPage([makeVenue('v-1', 'Cancha Ñuñoa', true)]))
  vi.mocked(venues.getVenueOccupancy).mockImplementation(async (_token, venueId, { from, days = 2 }) => ({
    venueId,
    from,
    days,
    blocks: [],
  }))
  vi.mocked(matches.createMatch).mockResolvedValue(makeMatchDetail({ id: 'm-new' }))
  vi.mocked(matches.cancelMatch).mockResolvedValue(undefined)

  const router = createMemoryRouter(routes, { initialEntries: ['/partidos/nuevo'] })
  const wrap = (children: ReactNode) => (
    <ToastProvider>
      <AuthContext.Provider
        value={{
          user: anaUser,
          accessToken: 'at-1',
          status: 'ready',
          login: vi.fn(),
          register: vi.fn(),
          loginWithGoogle: vi.fn(),
          logout: vi.fn(),
          updateUser: vi.fn(),
        }}
      >
        {children}
      </AuthContext.Provider>
    </ToastProvider>
  )
  render(wrap(<RouterProvider router={router} />))
  return { user: userEvent.setup(), matches }
}

const rivalTitle = () => screen.findByRole('heading', { level: 1, name: '¿A quién desafías?' })
const screenFallback = () => screen.queryByRole('status', { name: 'Cargando pantalla' })

/** Camina el wizard hasta "Desafío enviado" (rival → cancha → horario → revisión → lanzar). */
async function launchChallenge(user: User) {
  await rivalTitle()
  await user.click(await screen.findByRole('radio', { name: 'Leones' }))
  await user.click(screen.getByRole('button', { name: 'Seguir con Leones' }))
  await screen.findByRole('heading', { level: 1, name: '¿En qué cancha?' })
  await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
  await screen.findByRole('heading', { level: 1, name: '¿Cuándo se juega?' })
  const day = document.querySelector<HTMLInputElement>(`input[name="match-day"][value="${DAY}"]`)
  if (!day) throw new Error('sin día en la tira')
  if (!day.checked) await user.click(day)
  await screen.findByRole('tablist', { name: 'Bloque del día' })
  const tab = document.getElementById('match-start-tab-noche')
  if (tab && tab.getAttribute('aria-selected') !== 'true') fireEvent.click(tab)
  const slot = await screen.findByRole('radio', { name: '18:00' })
  await waitFor(() => expect(slot).toBeEnabled())
  await user.click(slot)
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
  await screen.findByRole('heading', { level: 1, name: 'Tu desafío está listo' })
  await user.click(screen.getByRole('button', { name: 'Enviar desafío' }))
  await screen.findByRole('heading', { level: 1, name: 'Desafío enviado a Leones.' })
}

describe('/partidos/nuevo · piezas diferidas sin precargar (SCRUM-190, B4)', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    window.addEventListener('error', silenceExpectedError)
  })

  afterEach(() => {
    window.removeEventListener('error', silenceExpectedError)
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.doUnmock(PICKER_MODULE)
    vi.doUnmock(MODAL_MODULE)
  })

  describe('selector de comunas (panel "Agregar comunas")', () => {
    it('mientras baja el chunk: spinner LOCAL "Cargando comunas" con el formulario montado, no la pantalla de carga; después el combobox', async () => {
      const held = heldChunk(() => vi.importActual<typeof import('../components/ComunaPicker')>(PICKER_MODULE))
      vi.doMock(PICKER_MODULE, held.factory)
      const { user } = await renderNewMatch({ teamHasComunas: false })

      await rivalTitle()
      await user.click(await screen.findByRole('button', { name: 'Agregar comunas' }))

      const panel = (await screen.findByRole('heading', { name: /Comunas de / })).closest('section') as HTMLElement
      expect(await within(panel).findByRole('status', { name: 'Cargando comunas' })).toBeInTheDocument()
      // El formulario sigue montado: ni pantalla de carga completa ni título del paso desaparecido.
      expect(screenFallback()).not.toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1, name: '¿A quién desafías?' })).toBeInTheDocument()
      expect(screen.queryByRole('combobox', { name: 'Comunas del equipo' })).not.toBeInTheDocument()

      await act(async () => {
        held.release()
      })
      expect(await screen.findByRole('combobox', { name: 'Comunas del equipo' })).toBeInTheDocument()
      expect(screen.queryByRole('status', { name: 'Cargando comunas' })).not.toBeInTheDocument()
      expect(screenFallback()).not.toBeInTheDocument()
    })

    it('si el chunk del selector rechaza: error LOCAL en el panel con "Reintentar"; el formulario y lo escrito siguen (SCRUM-208)', async () => {
      let attempts = 0
      vi.doMock(PICKER_MODULE, async () => {
        attempts += 1
        if (attempts === 1) throw new TypeError('Failed to fetch dynamically imported module')
        return vi.importActual<typeof import('../components/ComunaPicker')>(PICKER_MODULE)
      })
      const { user } = await renderNewMatch({ teamHasComunas: false })

      await rivalTitle()
      await user.click(await screen.findByRole('button', { name: 'Agregar comunas' }))

      const panel = (await screen.findByRole('heading', { name: /Comunas de / })).closest('section') as HTMLElement
      const alert = await within(panel).findByRole('alert')
      expect(alert).toHaveTextContent('No pudimos cargar el selector de comunas')
      // Sin pantalla completa de error: el paso sigue montado.
      expect(screen.queryByRole('heading', { name: 'No pudimos cargar esta pantalla' })).not.toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1, name: '¿A quién desafías?' })).toBeInTheDocument()

      await user.click(within(alert).getByRole('button', { name: 'Reintentar' }))
      expect(await within(panel).findByRole('combobox', { name: 'Comunas del equipo' })).toBeInTheDocument()
      expect(within(panel).queryByRole('alert')).not.toBeInTheDocument()
      expect(attempts).toBe(2)
    })
  })

  describe('modal "Retirar desafío"', () => {
    it('mientras baja el chunk no se pinta nada (ni modal ni fallback) y la pantalla "enviado" sigue; al resolverse aparece el modal', async () => {
      const held = heldChunk(() => vi.importActual<typeof import('../components/ConfirmModal')>(MODAL_MODULE))
      vi.doMock(MODAL_MODULE, held.factory)
      const { user, matches } = await renderNewMatch({ teamHasComunas: true })
      await launchChallenge(user)

      await user.click(screen.getByRole('button', { name: 'Retirar desafío' }))
      // Chunk en vuelo: sin diálogo, sin pantalla de carga completa, la pantalla "enviado" intacta.
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screenFallback()).not.toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1, name: 'Desafío enviado a Leones.' })).toBeInTheDocument()

      await act(async () => {
        held.release()
      })
      const dialog = await screen.findByRole('dialog', { name: '¿Retirar este desafío?' })
      expect(within(dialog).getByText('No se puede deshacer.')).toBeInTheDocument()
      expect(screenFallback()).not.toBeInTheDocument()

      await user.click(within(dialog).getByRole('button', { name: 'Retirar desafío' }))
      expect(matches.cancelMatch).toHaveBeenCalledWith('at-1', 'm-new')
      expect(await screen.findByRole('heading', { level: 1, name: 'Retiraste el desafío' })).toBeInTheDocument()
    })

    it('si el chunk del modal rechaza: la pantalla "enviado" sigue, avisa el error, no llama a cancelMatch y el botón reintenta (SCRUM-208)', async () => {
      let fail = true
      vi.doMock(MODAL_MODULE, async () => {
        if (fail) throw new TypeError('Failed to fetch dynamically imported module')
        return vi.importActual<typeof import('../components/ConfirmModal')>(MODAL_MODULE)
      })
      const { user, matches } = await renderNewMatch({ teamHasComunas: true })
      await launchChallenge(user)

      await user.click(screen.getByRole('button', { name: 'Retirar desafío' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos abrir la confirmación')
      expect(screen.getByRole('heading', { level: 1, name: 'Desafío enviado a Leones.' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'No pudimos cargar esta pantalla' })).not.toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(matches.cancelMatch).not.toHaveBeenCalled()
      expect(matches.createMatch).toHaveBeenCalledTimes(1)

      // Vuelve la red: el mismo botón es el reintento y abre el modal.
      fail = false
      await user.click(screen.getByRole('button', { name: 'Retirar desafío' }))
      expect(await screen.findByRole('dialog', { name: '¿Retirar este desafío?' })).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(matches.cancelMatch).not.toHaveBeenCalled()
    })
  })
})
