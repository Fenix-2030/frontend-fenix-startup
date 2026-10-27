import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { listMatches } from '../services/matches'
import type { MatchListData, MatchListParams } from '../services/matches'
import { makeMatch, matchPage } from '../test/matches-fixtures'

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

/** Separa el pedido del badge (limit=1) de los del listado. */
function mockLists(handler: (params: MatchListParams, signal?: AbortSignal) => Promise<MatchListData>, badgeTotal = 0) {
  vi.mocked(listMatches).mockImplementation((_token, params, signal) =>
    params.limit === 1 ? Promise.resolve(matchPage([], badgeTotal)) : handler(params, signal),
  )
}

function listCalls(): MatchListParams[] {
  return vi.mocked(listMatches).mock.calls.map((call) => call[1]).filter((params) => params.limit !== 1)
}

describe('/partidos (lista y bandeja)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('por default abre "Recibidos" (scope=received&status=propuesto) con badge del total', async () => {
    mockLists(() =>
      Promise.resolve(
        matchPage([makeMatch({ viewer: { isOwner: false, myTeamSide: 'rival', canAccept: true, canReject: true, canCancel: false } })], 3),
      ),
    )
    renderAt('/partidos')

    const tab = await screen.findByRole('tab', { name: /Recibidos/, selected: true })
    expect(await within(tab).findByText('3')).toBeInTheDocument()
    expect(listCalls()[0]).toEqual({ scope: 'received', status: 'propuesto', limit: 20, offset: 0 })
    const card = await screen.findByRole('link', { name: /Halcones/ })
    expect(card).toHaveAttribute('href', '/partidos/m-1')
    expect(within(card).getByText('Responder')).toBeInTheDocument()
    expect(within(card).getByText('Propuesto')).toBeInTheDocument()
    expect(within(card).getByText('Cancha Ñuñoa · Santiago')).toBeInTheDocument()
    expect(within(card).getByText('sáb 26 oct · 18:00–19:30')).toBeInTheDocument()
    // Mi equipo (rival) resaltado con texto para lectores de pantalla.
    expect(within(card).getByText('(tu equipo)', { exact: false })).toBeInTheDocument()
  })

  it('vacío de Recibidos', async () => {
    mockLists(() => Promise.resolve(matchPage([])))
    renderAt('/partidos')
    expect(await screen.findByText('No tienes partidos pendientes de respuesta')).toBeInTheDocument()
  })

  it('pestañas con ?tab=: Próximos (scope=all, filtro por chips) y Enviados (scope=sent)', async () => {
    const user = userEvent.setup()
    mockLists(() => Promise.resolve(matchPage([])))
    const { router } = renderAt('/partidos')
    await screen.findByText('No tienes partidos pendientes de respuesta')

    await user.click(screen.getByRole('tab', { name: 'Próximos' }))
    expect(await screen.findByText('Todavía no tienes partidos')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Proponer partido' })).toHaveLength(2)
    expect(router.state.location.search).toBe('?tab=proximos')
    expect(listCalls().at(-1)).toEqual({ scope: 'all', limit: 20, offset: 0 })
    expect(screen.getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Cancelado' }))
    expect(await screen.findByText('No hay partidos con ese estado')).toBeInTheDocument()
    expect(listCalls().at(-1)).toEqual({ scope: 'all', status: 'cancelado', limit: 20, offset: 0 })
    expect(router.state.location.search).toBe('?tab=proximos&estado=cancelado')
    await user.click(screen.getByRole('button', { name: 'Ver todos' }))
    expect(await screen.findByText('Todavía no tienes partidos')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Enviados' }))
    expect(await screen.findByText('Todavía no propusiste partidos')).toBeInTheDocument()
    expect(listCalls().at(-1)).toEqual({ scope: 'sent', limit: 20, offset: 0 })
  })

  it('teclado en el tablist: flechas, Home y End mueven la selección y el foco', async () => {
    const user = userEvent.setup()
    mockLists(() => Promise.resolve(matchPage([])))
    renderAt('/partidos?tab=enviados')
    const enviados = await screen.findByRole('tab', { name: 'Enviados', selected: true })
    expect(enviados).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('tab', { name: 'Próximos' })).toHaveAttribute('tabindex', '-1')
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', enviados.id)

    enviados.focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: /Recibidos/ })).toHaveFocus()
    expect(screen.getByRole('tab', { name: /Recibidos/ })).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowLeft}')
    expect(screen.getByRole('tab', { name: 'Enviados' })).toHaveFocus()
    await user.keyboard('{Home}')
    expect(screen.getByRole('tab', { name: /Recibidos/ })).toHaveFocus()
    await user.keyboard('{End}')
    expect(screen.getByRole('tab', { name: 'Enviados' })).toHaveAttribute('aria-selected', 'true')
  })

  it('error → mensaje + Reintentar vuelve a pedir', async () => {
    const user = userEvent.setup()
    let fail = true
    mockLists(() =>
      fail ? Promise.reject(new ApiError('Error interno del servidor', 500)) : Promise.resolve(matchPage([])),
    )
    renderAt('/partidos?tab=proximos')
    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno del servidor')
    fail = false
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Todavía no tienes partidos')).toBeInTheDocument()
  })

  it('401 cierra la sesión', async () => {
    mockLists(() => Promise.reject(new ApiError('Sesión inválida', 401)))
    const { logout } = renderAt('/partidos')
    await vi.waitFor(() => expect(logout).toHaveBeenCalled())
  })

  it('"Cargar más" pide la página siguiente y agrega las cards', async () => {
    const user = userEvent.setup()
    mockLists((params) =>
      Promise.resolve(
        params.offset === 0
          ? matchPage([makeMatch({ id: 'm-1' })], 2)
          : matchPage([makeMatch({ id: 'm-2', venue: { id: 'v-2', name: 'Cancha Dos', address: 'x', city: 'Santiago' } })], 2, 1),
      ),
    )
    renderAt('/partidos?tab=enviados')
    await user.click(await screen.findByRole('button', { name: 'Cargar más' }))
    expect(await screen.findByText('Cancha Dos · Santiago')).toBeInTheDocument()
    expect(listCalls().at(-1)).toEqual({ scope: 'sent', limit: 20, offset: 1 })
    expect(screen.getAllByRole('link', { name: /Halcones/ })).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument()
  })

  it('cambiar de pestaña aborta un "Cargar más" en vuelo y su respuesta no se mezcla', async () => {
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
    await user.click(await screen.findByRole('button', { name: 'Cargar más' }))
    expect(screen.getByRole('button', { name: 'Cargando…' })).toBeDisabled()

    await user.click(screen.getByRole('tab', { name: 'Próximos' }))
    expect(moreSignal?.aborted).toBe(true)
    await act(async () => {
      resolveMore?.(matchPage([makeMatch({ id: 'm-late' })], 2, 1))
    })
    expect(await screen.findByText('Todavía no tienes partidos')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Halcones/ })).not.toBeInTheDocument()
  })
})
