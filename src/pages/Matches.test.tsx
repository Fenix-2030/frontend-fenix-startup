import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { listMatches } from '../services/matches'
import type { MatchListData, MatchListParams, MatchSummary } from '../services/matches'
import { NO_VIEWER, makeMatch as makeFixture, matchPage } from '../test/matches-fixtures'
import { formatLongDay, formatShortDay } from '../utils/matchSchedule'
import { addDaysToKey, santiagoDayKey, santiagoWallTimeToDate } from '../utils/matchSlots'
import { Matches } from './Matches'

vi.mock('../services/matches', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/matches')>()),
  listMatches: vi.fn(),
  getMatch: vi.fn(),
  createMatch: vi.fn(),
  acceptMatch: vi.fn(),
  rejectMatch: vi.fn(),
  cancelMatch: vi.fn(),
}))

const anaUser = { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' }

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const logout = vi.fn()
  render(
    <ToastProvider>
      <AuthContext.Provider
        value={{
          user: anaUser,
          accessToken: 'at-1',
          status: 'ready',
          login: vi.fn(),
          register: vi.fn(),
          loginWithGoogle: vi.fn(),
          logout,
          updateUser: vi.fn(),
        }}
      >
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </ToastProvider>,
  )
  return { router, logout }
}

function mockLists(handler: (params: MatchListParams, signal?: AbortSignal) => Promise<MatchListData>) {
  vi.mocked(listMatches).mockImplementation((_token, params, signal) => handler(params, signal))
}

function listCalls(): MatchListParams[] {
  return vi.mocked(listMatches).mock.calls.map((call) => call[1])
}

const CAPTAIN = { ...NO_VIEWER, myTeamSide: 'rival' as const, canAccept: true, canReject: true }
const PLAYER = { ...NO_VIEWER, myTeamSide: 'rival' as const }

/** Fechas relativas a hoy en hora de Chile (la UI muestra America/Santiago, SCRUM-127), para que no caduquen. */
function daysFromNow(days: number, hours: number, minutes = 0): Date {
  const date = santiagoWallTimeToDate(addDaysToKey(santiagoDayKey(new Date()), days), hours * 60 + minutes)
  if (date === null) {
    throw new Error('hora inexistente en Chile')
  }
  return date
}
const FUTURE_START = daysFromNow(10, 18)
const FUTURE = { startAt: FUTURE_START.toISOString(), endAt: daysFromNow(10, 19, 30).toISOString() }
const FUTURE_META = `${formatShortDay(FUTURE_START)} · 18:00`

/** Partido de prueba con fecha futura relativa (10 días, 18:00–19:30). */
function makeMatch(overrides: Partial<MatchSummary> = {}): MatchSummary {
  return makeFixture({ ...FUTURE, ...overrides })
}

/** Desafío recibido: por defecto futuro y para el capitán rival. */
function received(id: string, overrides: Partial<MatchSummary> = {}): MatchSummary {
  return makeMatch({ id, viewer: { ...CAPTAIN }, ...overrides })
}

const PAST = {
  startAt: daysFromNow(-3, 18).toISOString(),
  endAt: daysFromNow(-3, 19, 30).toISOString(),
  viewer: { ...NO_VIEWER, myTeamSide: 'rival' as const },
}

function rowFor(id: string): HTMLElement {
  // SCRUM-199: las filas cuyo cierre pide acción van directo a /resultado.
  const row = screen
    .getAllByRole('link')
    .find((link) => [`/partidos/${id}`, `/partidos/${id}/resultado`].includes(link.getAttribute('href') ?? ''))
  if (!row) throw new Error(`sin fila ${id}`)
  return row
}

describe('/partidos — bandeja de El Desafío (SCRUM-125)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('AC-1: por default abre Recibidos (scope=received); el desafío futuro se destaca con escudos, vs, cancha, día y hora', async () => {
    mockLists(() => Promise.resolve(matchPage([received('m-1')])))
    renderAt('/partidos')

    expect(await screen.findByRole('heading', { level: 1, name: 'Mis desafíos' })).toBeInTheDocument()
    expect(screen.getAllByRole('main')).toHaveLength(1)
    const tab = await screen.findByRole('tab', { name: /Recibidos/, selected: true })
    expect(listCalls()).toEqual([{ scope: 'received', limit: 20, offset: 0 }])

    const row = await screen.findByRole('link', { name: /Halcones contra Leones/ })
    expect(row).toHaveAttribute('href', '/partidos/m-1')
    expect(row).toHaveAttribute('data-tone', 'desafio')
    expect(row).toHaveAccessibleName(
      `Halcones contra Leones, Cancha Ñuñoa, ${formatLongDay(FUTURE.startAt)}, 18:00, 90 minutos. Te desafiaron. Responder.`,
    )
    expect(within(row).getByText('Te desafiaron')).toBeInTheDocument()
    expect(within(row).getByText(`Cancha Ñuñoa · ${FUTURE_META}`)).toBeInTheDocument()
    expect(within(row).getByText('HA')).toBeInTheDocument()
    expect(within(row).getByText('LE')).toBeInTheDocument()
    expect(within(row).getAllByText('vs').length).toBeGreaterThan(0)
    // Contador = pendientes futuros (1).
    expect(within(tab).getByText('1')).toBeInTheDocument()
    expect(within(tab).getByText(/1 pendiente$/)).toBeInTheDocument()
  })

  it('AC-1/AC-2: pendientes futuros arriba; vencidos y otros estados después, sin destacar y sin sumar al contador', async () => {
    mockLists(() =>
      Promise.resolve(
        matchPage([
          received('m-past', PAST),
          received('m-conf', { status: 'confirmado', viewer: { ...NO_VIEWER, myTeamSide: 'rival' } }),
          received('m-a'),
          received('m-b', { startAt: daysFromNow(17, 20).toISOString(), endAt: daysFromNow(17, 21).toISOString() }),
        ]),
      ),
    )
    renderAt('/partidos?tab=recibidos')

    await screen.findByText('La fecha ya pasó')
    const order = screen.getAllByRole('link').map((link) => link.getAttribute('href')).filter((href) => href?.startsWith('/partidos/m-'))
    expect(order).toEqual(['/partidos/m-a', '/partidos/m-b', '/partidos/m-past', '/partidos/m-conf'])

    const past = rowFor('m-past')
    expect(past).toHaveAttribute('data-tone', 'normal')
    expect(within(past).getByText('La fecha ya pasó')).toBeInTheDocument()
    expect(within(past).queryByText('Te desafiaron')).not.toBeInTheDocument()
    expect(within(rowFor('m-conf')).getByText('Confirmado')).toBeInTheDocument()

    const tab = screen.getByRole('tab', { name: /Recibidos/ })
    expect(within(tab).getByText('2')).toBeInTheDocument()
  })

  it('AC-2: con páginas sin cargar, el contador es un piso ("N+"), no el total del backend', async () => {
    mockLists(() => Promise.resolve(matchPage([received('m-past', PAST), received('m-a')], 75)))
    renderAt('/partidos')
    const tab = await screen.findByRole('tab', { name: /Recibidos/ })
    expect(await within(tab).findByText('1+')).toBeInTheDocument()
    expect(within(tab).getByText(/1 o más pendientes/)).toBeInTheDocument()
    expect(within(tab).queryByText('75')).not.toBeInTheDocument()
  })

  it('AC-2: sin pendientes futuros no hay contador', async () => {
    mockLists(() => Promise.resolve(matchPage([received('m-past', PAST)])))
    renderAt('/partidos')
    await screen.findByText('La fecha ya pasó')
    expect(screen.getByRole('tab', { name: 'Recibidos' })).toBeInTheDocument()
  })

  it('AC-3: un jugador no capitán ve el desafío en modo lectura con "Tu capitán decide"', async () => {
    mockLists(() => Promise.resolve(matchPage([received('m-1', { viewer: { ...PLAYER } })])))
    renderAt('/partidos')
    const row = await screen.findByRole('link', { name: /Halcones contra Leones/ })
    expect(within(row).getByText('Tu capitán decide')).toBeInTheDocument()
    expect(within(row).queryByText('Responder')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Aceptar|Rechazar/ })).not.toBeInTheDocument()
  })

  it('AC-4: Enviados (scope=sent) muestra "Esperando respuesta"; Confirmados pide scope=all&status=confirmado', async () => {
    const user = userEvent.setup()
    mockLists((params) => {
      if (params.scope === 'sent') {
        return Promise.resolve(
          matchPage([
            makeMatch({ id: 'm-s', viewer: { ...NO_VIEWER, isOwner: true, myTeamSide: 'proponente', canCancel: true } }),
            makeMatch({ id: 'm-s-past', ...PAST }),
          ]),
        )
      }
      if (params.status === 'confirmado') {
        return Promise.resolve(matchPage([makeMatch({ id: 'm-c', status: 'confirmado' })]))
      }
      return Promise.resolve(matchPage([received('m-r')]))
    })
    const { router } = renderAt('/partidos')
    await screen.findByRole('link', { name: /Te desafiaron/ })

    await user.click(screen.getByRole('tab', { name: 'Enviados' }))
    expect(await within(await screen.findByRole('tabpanel')).findByText('Esperando respuesta')).toBeInTheDocument()
    expect(rowFor('m-s')).toHaveAttribute('data-tone', 'normal')
    expect(within(rowFor('m-s-past')).getByText('La fecha ya pasó')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?tab=enviados')
    expect(listCalls().at(-1)).toEqual({ scope: 'sent', limit: 20, offset: 0 })
    // El contador de Recibidos se conserva al cambiar de pestaña, sin volver a pedirlo.
    expect(within(screen.getByRole('tab', { name: /Recibidos/ })).getByText('1')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Confirmados' }))
    expect(await screen.findByRole('link', { name: /Confirmado/ })).toHaveAttribute('href', '/partidos/m-c')
    expect(listCalls().at(-1)).toEqual({ scope: 'all', status: 'confirmado', limit: 20, offset: 0 })
    expect(listCalls()).toHaveLength(3)
  })

  it('AC-5: Recibidos vacío → "Nadie te ha desafiado todavía" con CTA a /partidos/nuevo', async () => {
    mockLists(() => Promise.resolve(matchPage([])))
    renderAt('/partidos')
    expect(await screen.findByRole('heading', { name: 'Nadie te ha desafiado todavía' })).toBeInTheDocument()
    const ctas = screen.getAllByRole('link', { name: 'Desafía a un equipo' })
    expect(ctas).toHaveLength(1)
    expect(ctas[0]).toHaveAttribute('href', '/partidos/nuevo')
  })

  it('AC-5: vacíos de Enviados y Confirmados', async () => {
    mockLists(() => Promise.resolve(matchPage([])))
    renderAt('/partidos?tab=enviados')
    expect(await screen.findByRole('heading', { name: 'Todavía no has desafiado a nadie' })).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('tab', { name: 'Confirmados' }))
    expect(await screen.findByRole('heading', { name: 'Todavía no tienes partidos confirmados' })).toBeInTheDocument()
  })

  it('AC-5: carga con esqueleto de filas y CTA de cabecera cuando hay datos', async () => {
    let resolve: ((data: MatchListData) => void) | null = null
    mockLists(
      () =>
        new Promise((r) => {
          resolve = r
        }),
    )
    renderAt('/partidos')
    expect(await screen.findByRole('status', { name: 'Cargando desafíos' })).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    await act(async () => {
      resolve?.(matchPage([received('m-1')]))
    })
    expect(screen.queryByRole('status', { name: 'Cargando desafíos' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Desafía a un equipo' })).toHaveAttribute('href', '/partidos/nuevo')
  })

  it('AC-5: error de red → mensaje y "Reintentar" vuelve a pedir', async () => {
    const user = userEvent.setup()
    let fail = true
    mockLists(() => (fail ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(matchPage([]))))
    renderAt('/partidos?tab=confirmados')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No pudimos cargar tus desafíos')
    fail = false
    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('heading', { name: 'Todavía no tienes partidos confirmados' })).toBeInTheDocument()
    expect(listCalls()).toHaveLength(2)
  })

  it('AC-5: un error del backend muestra su mensaje', async () => {
    mockLists(() => Promise.reject(new ApiError('Error interno del servidor', 500)))
    renderAt('/partidos')
    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno del servidor')
  })

  it('AC-5: 401 cierra la sesión', async () => {
    mockLists(() => Promise.reject(new ApiError('Sesión inválida', 401)))
    const { logout } = renderAt('/partidos')
    await vi.waitFor(() => expect(logout).toHaveBeenCalled())
  })

  it('AC-6: "Ver más" pide la página siguiente con offset (limit 20) y agrega filas', async () => {
    const user = userEvent.setup()
    mockLists((params) =>
      Promise.resolve(
        params.offset === 0
          ? matchPage([received('m-1')], 2)
          : matchPage([received('m-2', { venue: { id: 'v-2', name: 'Cancha Dos', address: 'x', city: 'Santiago' } })], 2, 1),
      ),
    )
    renderAt('/partidos')
    const tab = await screen.findByRole('tab', { name: /Recibidos/ })
    expect(await within(tab).findByText('1+')).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Ver más' }))
    expect(await screen.findByText(`Cancha Dos · ${FUTURE_META}`)).toBeInTheDocument()
    expect(listCalls().at(-1)).toEqual({ scope: 'received', limit: 20, offset: 1 })
    expect(listCalls().every((params) => (params.limit ?? 0) <= 50)).toBe(true)
    expect(screen.getAllByRole('link', { name: /Halcones contra Leones/ })).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Ver más' })).not.toBeInTheDocument()
    expect(within(tab).getByText('2')).toBeInTheDocument()
  })

  it('AC-6: si falla "Ver más", explica y deja reintentar sin perder las filas; 401 cierra sesión', async () => {
    const user = userEvent.setup()
    let more: 'fail' | '401' | 'ok' = 'fail'
    mockLists((params) => {
      if (params.offset === 0) return Promise.resolve(matchPage([makeMatch({ id: 'm-1' })], 2))
      if (more === 'fail') return Promise.reject(new TypeError('Failed to fetch'))
      if (more === '401') return Promise.reject(new ApiError('Sesión inválida', 401))
      return Promise.resolve(matchPage([makeMatch({ id: 'm-2' })], 2, 1))
    })
    const { logout } = renderAt('/partidos?tab=enviados')
    await user.click(await screen.findByRole('button', { name: 'Ver más' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Se cortó la conexión')
    expect(rowFor('m-1')).toBeInTheDocument()
    more = 'ok'
    await user.click(screen.getByRole('button', { name: 'Ver más' }))
    expect(await screen.findAllByRole('link', { name: /Halcones contra Leones/ })).toHaveLength(2)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(logout).not.toHaveBeenCalled()
  })

  it('AC-6: 401 en "Ver más" cierra la sesión', async () => {
    const user = userEvent.setup()
    mockLists((params) =>
      params.offset === 0
        ? Promise.resolve(matchPage([makeMatch({ id: 'm-1' })], 2))
        : Promise.reject(new ApiError('Sesión inválida', 401)),
    )
    const { logout } = renderAt('/partidos?tab=enviados')
    await user.click(await screen.findByRole('button', { name: 'Ver más' }))
    await vi.waitFor(() => expect(logout).toHaveBeenCalled())
  })

  it('cambiar de pestaña aborta un "Ver más" en vuelo y su respuesta no se mezcla', async () => {
    const user = userEvent.setup()
    let resolveMore: ((data: MatchListData) => void) | null = null
    let moreSignal: AbortSignal | undefined
    mockLists((params, signal) => {
      if (params.scope === 'sent' && params.offset === 0) {
        return Promise.resolve(matchPage([makeMatch({ id: 'm-1' })], 2))
      }
      if (params.scope === 'sent') {
        moreSignal = signal
        return new Promise((resolve) => {
          resolveMore = resolve
        })
      }
      return Promise.resolve(matchPage([]))
    })
    renderAt('/partidos?tab=enviados')
    await user.click(await screen.findByRole('button', { name: 'Ver más' }))
    expect(screen.getByRole('button', { name: 'Cargando…' })).toBeDisabled()

    await user.click(screen.getByRole('tab', { name: 'Confirmados' }))
    expect(moreSignal?.aborted).toBe(true)
    await act(async () => {
      resolveMore?.(matchPage([makeMatch({ id: 'm-late' })], 2, 1))
    })
    expect(await screen.findByRole('heading', { name: 'Todavía no tienes partidos confirmados' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Halcones/ })).not.toBeInTheDocument()
  })

  it('AC-7: tablist con foco itinerante; flechas, Home y End mueven selección y foco', async () => {
    const user = userEvent.setup()
    mockLists(() => Promise.resolve(matchPage([])))
    renderAt('/partidos?tab=enviados')
    expect(screen.getByRole('tablist', { name: 'Mis desafíos' })).toBeInTheDocument()
    const enviados = await screen.findByRole('tab', { name: 'Enviados', selected: true })
    expect(enviados).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('tab', { name: 'Confirmados' })).toHaveAttribute('tabindex', '-1')
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', enviados.id)

    enviados.focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'Confirmados' })).toHaveFocus()
    expect(screen.getByRole('tab', { name: 'Confirmados' })).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: /Recibidos/ })).toHaveFocus()
    await user.keyboard('{ArrowLeft}')
    expect(screen.getByRole('tab', { name: 'Confirmados' })).toHaveFocus()
    await user.keyboard('{Home}')
    expect(screen.getByRole('tab', { name: /Recibidos/ })).toHaveFocus()
    await user.keyboard('{End}')
    expect(screen.getByRole('tab', { name: 'Confirmados' })).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('a')
    expect(screen.getByRole('tab', { name: 'Confirmados' })).toHaveFocus()
    // Clic en la pestaña ya seleccionada no vuelve a pedir.
    const calls = listCalls().length
    await user.click(screen.getByRole('tab', { name: 'Confirmados' }))
    expect(listCalls()).toHaveLength(calls)
  })

  it('AC-7: con "reducir movimiento" la bandeja queda en modo estático (2D)', async () => {
    mockLists(() => Promise.resolve(matchPage([])))
    renderAt('/partidos?reduced=1')
    await screen.findByRole('heading', { name: 'Nadie te ha desafiado todavía' })
    expect(document.querySelector('.pzb')).toHaveAttribute('data-mode', '2d')
  })

  it('el enlace viejo ?tab=proximos cae en Confirmados', async () => {
    mockLists(() => Promise.resolve(matchPage([])))
    renderAt('/partidos?tab=proximos')
    expect(await screen.findByRole('tab', { name: 'Confirmados', selected: true })).toBeInTheDocument()
    expect(listCalls()[0]).toEqual({ scope: 'all', status: 'confirmado', limit: 20, offset: 0 })
  })

  it('partido legado (sin rival) o con fechas inválidas: la fila no se rompe', async () => {
    mockLists(() =>
      Promise.resolve(
        matchPage([
          makeMatch({
            id: 'm-legacy',
            status: 'confirmado',
            startAt: 'no-es-fecha',
            endAt: 'tampoco',
            teams: [{ id: 'team-1', name: 'Halcones', sport: 'futbol', logoUrl: null, side: null }],
          }),
          makeMatch({ id: 'm-empty', status: 'confirmado', teams: [] }),
        ]),
      ),
    )
    renderAt('/partidos?tab=confirmados')
    const legacy = await screen.findByRole('link', { name: 'Halcones contra Equipo, Cancha Ñuñoa. Confirmado.' })
    expect(within(legacy).getByText('Cancha Ñuñoa · —')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Equipo contra Equipo/ })).toHaveAttribute('href', '/partidos/m-empty')
  })

  it('sin token no pide la bandeja (queda en carga)', () => {
    render(
      <AuthContext.Provider
        value={{
          user: null,
          accessToken: null,
          status: 'ready',
          login: vi.fn(),
          register: vi.fn(),
          loginWithGoogle: vi.fn(),
          logout: vi.fn(),
          updateUser: vi.fn(),
        }}
      >
        <MemoryRouter initialEntries={['/partidos']}>
          <Matches />
        </MemoryRouter>
      </AuthContext.Provider>,
    )
    expect(screen.getByRole('status', { name: 'Cargando desafíos' })).toBeInTheDocument()
    expect(listMatches).not.toHaveBeenCalled()
  })

  it('escudo con logo que falla → iniciales', async () => {
    mockLists(() =>
      Promise.resolve(
        matchPage([
          received('m-1', {
            teams: [
              { id: 'team-1', name: 'Halcones del Barrio', sport: 'futbol', logoUrl: 'https://x.test/h.png', side: 'proponente' },
              { id: 'team-2', name: 'Leones', sport: 'futbol', logoUrl: null, side: 'rival' },
            ],
          }),
        ]),
      ),
    )
    renderAt('/partidos')
    const row = await screen.findByRole('link', { name: /Halcones del Barrio contra Leones/ })
    const img = row.querySelector('img')
    expect(img).not.toBeNull()
    expect(within(row).queryByText('HD')).not.toBeInTheDocument()
    fireEvent.error(img as HTMLImageElement)
    expect(within(row).getByText('HD')).toBeInTheDocument()
    expect(row.querySelector('img')).toBeNull()
  })

  it('SCRUM-198 AC-5: con `closure` la fila muestra el estado del cierre; sin él, queda como antes', async () => {
    const played = { status: 'PLAYED', myReport: null, rivalReport: null, result: { home: 3, away: 2 } } as const
    const pending = { status: 'PENDING', myReport: null, rivalReport: null, result: null } as const
    mockLists(() =>
      Promise.resolve(
        matchPage([
          makeFixture({ id: 'm-1', ...PAST, status: 'confirmado', closure: played }),
          makeFixture({ id: 'm-2', ...PAST, status: 'confirmado', closure: pending }),
          makeFixture({ id: 'm-3', ...PAST, status: 'confirmado', closure: null }),
          makeMatch({ id: 'm-4', status: 'confirmado' }),
        ]),
      ),
    )
    renderAt('/partidos?tab=confirmados')

    await screen.findByRole('link', { name: /Jugado\. Halcones 3, Leones 2\.$/ })
    expect(within(rowFor('m-1')).getByText('Jugado')).toBeInTheDocument()
    expect(within(rowFor('m-1')).getByText('Halcones 3, Leones 2')).toBeInTheDocument()
    expect(rowFor('m-1')).toHaveAttribute('data-tone', 'normal')
    expect(within(rowFor('m-2')).getByText('Falta el resultado')).toBeInTheDocument()
    expect(rowFor('m-2')).toHaveAttribute('data-tone', 'desafio')
    expect(within(rowFor('m-3')).getByText('Confirmado')).toBeInTheDocument()
    expect(within(rowFor('m-4')).getByText('Confirmado')).toBeInTheDocument()
  })
})
