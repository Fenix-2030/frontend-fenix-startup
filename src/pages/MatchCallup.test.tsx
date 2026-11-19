import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { CLOSED_TEXT } from '../features/convocatoria/convocatoria'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { getCallup, respondCallup, saveCallup } from '../services/callup'
import { getMatch } from '../services/matches'
import { getVenue } from '../services/venues'
import type { VenueDetail } from '../services/venues'
import { makeCallup, playerCallup } from '../test/callup-fixtures'
import { makeMatchDetail } from '../test/matches-fixtures'

/*
 * Como NewVenue.test (SCRUM-210): el test del menú abre y cierra tres menús de Base UI dentro del
 * router completo (~1–2 s de CPU). Con la CPU compartida pasa de los 5 s por defecto sin estar
 * colgado; con 15 s un test colgado sigue fallando y uno lento por la máquina no.
 */
vi.setConfig({ testTimeout: 15_000 })

vi.mock('../services/callup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/callup')>()),
  getCallup: vi.fn(),
  saveCallup: vi.fn(),
  respondCallup: vi.fn(),
}))

vi.mock('../services/matches', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/matches')>()),
  listMatches: vi.fn(() => new Promise(() => {})),
  getMatch: vi.fn(),
}))

vi.mock('../services/venues', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/venues')>()),
  getVenue: vi.fn(),
}))

const anaUser = { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' }

/** Sábado 21 nov 2026, 20:00–21:30 en Chile. */
const MATCH = makeMatchDetail({ status: 'confirmado', startAt: '2026-11-21T23:00:00.000Z', endAt: '2026-11-22T00:30:00.000Z' })

function venue(price: unknown): VenueDetail {
  return {
    id: 'v-1',
    name: 'Cancha Ñuñoa',
    sports: ['futbol'],
    city: 'Santiago',
    address: 'Av. Grecia 2001',
    photos: [],
    lat: null,
    lng: null,
    createdAt: '2026-10-20T00:00:00.000Z',
    archived: false,
    updatedAt: '2026-10-20T00:00:00.000Z',
    owner: { id: 'usr-9', nombre: 'Dueño' },
    price,
  } as VenueDetail
}

function renderCallup(id = 'm-1') {
  const router = createMemoryRouter(routes, { initialEntries: [`/partidos/${id}/convocatoria`] })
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
          logout: vi.fn(),
          updateUser: vi.fn(),
        }}
      >
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </ToastProvider>,
  )
  return { router, user: userEvent.setup() }
}

const blueButtons = () => document.querySelectorAll('.pzcv-btn--primary')
const live = () => document.querySelector('.pzcv-wrap > p[aria-live="polite"]')

describe('/partidos/:matchId/convocatoria (SCRUM-227)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getMatch).mockResolvedValue(MATCH)
    vi.mocked(getVenue).mockResolvedValue(venue(null))
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('vista del jugador (AC2, AC4)', () => {
    it('muestra el partido, su puesto, quiénes confirmaron y "Voy" (único azul) / "No puedo"', async () => {
      vi.mocked(getCallup).mockResolvedValue(playerCallup())
      renderCallup()

      expect(await screen.findByRole('heading', { level: 1, name: 'Te convocaron para el sábado' })).toBeInTheDocument()
      expect(screen.getByText('Tu puesto').nextElementSibling).toHaveTextContent('Titular')
      expect(screen.getByText('Ya confirmaron 2 de 4: Ana y Beto.')).toBeInTheDocument()
      expect(screen.getByText('Si no puedes, tu capitán recibe el aviso para reemplazarte.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Voy' })).toHaveClass('pzcv-btn--primary')
      expect(screen.getByRole('button', { name: 'No puedo' })).not.toHaveClass('pzcv-btn--primary')
      expect(blueButtons()).toHaveLength(1)
      expect(getCallup).toHaveBeenCalledWith('at-1', 'm-1', null, expect.any(AbortSignal))
    })

    it('responder "Voy" muestra la respuesta y deja cambiarla a "No puedo"', async () => {
      vi.mocked(getCallup).mockResolvedValue(playerCallup())
      vi.mocked(respondCallup).mockResolvedValue(playerCallup({ mine: { role: 'titular', response: 'voy' } }))
      const { user } = renderCallup()

      await user.click(await screen.findByRole('button', { name: 'Voy' }))

      expect(respondCallup).toHaveBeenCalledWith('at-1', 'm-1', 'voy', null)
      expect(await screen.findByText('Vas al partido.')).toBeInTheDocument()
      expect(live()).toHaveTextContent('Listo: vas al partido.')
      expect(screen.queryByRole('button', { name: 'Voy' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'No puedo' })).toBeInTheDocument()
    })

    it('tras "No puedo" ofrece volver a "Voy" (azul) y no repite el aviso', async () => {
      vi.mocked(getCallup).mockResolvedValue(playerCallup({ mine: { role: 'banca', response: 'no_puedo' } }))
      renderCallup()

      expect(await screen.findByText('Avisaste que no puedes.')).toBeInTheDocument()
      expect(screen.getByText('Tu puesto').nextElementSibling).toHaveTextContent('Banca')
      expect(screen.getByRole('button', { name: 'Voy' })).toHaveClass('pzcv-btn--primary')
      expect(screen.queryByRole('button', { name: 'No puedo' })).not.toBeInTheDocument()
      expect(screen.queryByText(/tu capitán recibe el aviso/)).not.toBeInTheDocument()
    })

    it('no convocado: mensaje claro y sin botones', async () => {
      vi.mocked(getCallup).mockResolvedValue(playerCallup({ mine: null }))
      renderCallup()

      expect(await screen.findByRole('heading', { level: 1, name: 'No estás en la convocatoria' })).toBeInTheDocument()
      expect(screen.getByText(/Tu capitán todavía no te suma a este partido/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Voy' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'No puedo' })).not.toBeInTheDocument()
    })

    it('la cuota aparece solo si la cancha tiene precio (precio × 1,5 h ÷ 4 convocados)', async () => {
      vi.mocked(getVenue).mockResolvedValue(venue({ perHour: 20000, format: null, note: null }))
      vi.mocked(getCallup).mockResolvedValue(playerCallup())
      renderCallup()

      expect(await screen.findByText('$7.500 por jugador')).toBeInTheDocument()
      expect(getVenue).toHaveBeenCalledWith('v-1', 'at-1', expect.any(AbortSignal))
    })

    it('sin precio (o si la cancha no carga) no hay cuota', async () => {
      vi.mocked(getVenue).mockRejectedValue(new ApiError('x', 500))
      vi.mocked(getCallup).mockResolvedValue(playerCallup())
      renderCallup()

      await screen.findByRole('heading', { level: 1 })
      expect(screen.queryByText('Cuota')).not.toBeInTheDocument()
    })

    it('convocatoria cerrada: solo lectura con explicación (AC5)', async () => {
      vi.mocked(getCallup).mockResolvedValue(playerCallup({ closed: true, mine: { role: 'titular', response: 'voy' } }))
      renderCallup()

      expect(await screen.findByText(CLOSED_TEXT)).toBeInTheDocument()
      expect(screen.getByText('Vas al partido.')).toBeInTheDocument()
      expect(screen.queryAllByRole('button')).toHaveLength(0)
    })

    it('no convocado con la convocatoria cerrada: solo el aviso de cerrada', async () => {
      vi.mocked(getCallup).mockResolvedValue(playerCallup({ mine: null, closed: true }))
      renderCallup()

      expect(await screen.findByText(CLOSED_TEXT)).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1, name: 'No estás en la convocatoria' })).toBeInTheDocument()
      expect(screen.queryByText(/te llegará una notificación/)).not.toBeInTheDocument()
      expect(screen.queryAllByRole('button')).toHaveLength(0)
    })

    it('canEdit false con la convocatoria abierta muestra la vista de jugador aunque llegue notConvened', async () => {
      vi.mocked(getCallup).mockResolvedValue(playerCallup({ closed: false, notConvened: [{ userId: 'usr-5', name: 'Eli' }] }))
      renderCallup()

      expect(await screen.findByRole('heading', { level: 1, name: 'Te convocaron para el sábado' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Guardar convocatoria' })).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { level: 2, name: 'No convocados' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Voy' })).toBeInTheDocument()
    })

    it('si responder choca con la convocatoria cerrada (409), pasa a solo lectura', async () => {
      vi.mocked(getCallup).mockResolvedValueOnce(playerCallup()).mockResolvedValue(playerCallup({ closed: true }))
      vi.mocked(respondCallup).mockRejectedValue(new ApiError('cerrada', 409, [], 'http', 'CALLUP_CLOSED'))
      const { user } = renderCallup()

      await user.click(await screen.findByRole('button', { name: 'No puedo' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(CLOSED_TEXT)
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Voy' })).not.toBeInTheDocument())
      expect(getCallup).toHaveBeenCalledTimes(2)
    })
  })

  describe('vista del capitán (AC3)', () => {
    it('título, conteos, secciones y "Guardar convocatoria" como único azul', async () => {
      vi.mocked(getCallup).mockResolvedValue(makeCallup())
      renderCallup()

      const title = await screen.findByRole('heading', { level: 1 })
      expect(title).toHaveTextContent('¿Quiénes van el sábado?')
      const stats = screen.getByRole('list', { name: 'Resumen de la convocatoria' })
      expect(stats).toHaveTextContent('3 titulares')
      expect(stats).toHaveTextContent('1 en banca')
      expect(stats).toHaveTextContent('1 sin responder')
      for (const name of ['Titulares', 'Banca', 'No convocados']) {
        expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument()
      }
      const titulares = screen.getByRole('region', { name: 'Titulares' })
      expect(within(titulares).getByRole('button', { name: 'Ana, capitán, titular, va. Mover' })).toBeInTheDocument()
      expect(within(titulares).getByRole('button', { name: 'Caro, titular, sin responder. Mover' })).toBeInTheDocument()
      expect(within(screen.getByRole('region', { name: 'Banca' })).getByText('No puede')).toBeInTheDocument()
      expect(within(screen.getByRole('region', { name: 'No convocados' })).getByRole('button', { name: 'Eli, no convocado. Mover' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Guardar convocatoria' })).toHaveClass('pzcv-btn--primary')
      expect(blueButtons()).toHaveLength(1)
      expect(screen.queryByText('Les avisaremos cuando el rival acepte.')).not.toBeInTheDocument()
    })

    it('el menú "Titular / Banca / Quitar" mueve fichas, actualiza conteos y guarda la lista', async () => {
      vi.mocked(getCallup).mockResolvedValue(makeCallup())
      vi.mocked(saveCallup).mockImplementation(async () => makeCallup())
      const { user } = renderCallup()

      await user.click(await screen.findByRole('button', { name: 'Caro, titular, sin responder. Mover' }))
      const menu = await screen.findByRole('menu')
      expect(within(menu).getByRole('menuitem', { name: /Titular/ })).toHaveAttribute('aria-disabled', 'true')
      await user.click(within(menu).getByRole('menuitem', { name: 'Banca' }))

      await waitFor(() => expect(within(screen.getByRole('region', { name: 'Banca' })).getByText('Caro')).toBeInTheDocument())
      const stats = screen.getByRole('list', { name: 'Resumen de la convocatoria' })
      expect(stats).toHaveTextContent('2 titulares')
      expect(stats).toHaveTextContent('2 en banca')
      expect(screen.getByText('Tienes cambios sin guardar.')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Eli, no convocado. Mover' }))
      expect(within(await screen.findByRole('menu')).queryByRole('menuitem', { name: /Quitar/ })).not.toBeInTheDocument()
      await user.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Titular' }))

      await user.click(screen.getByRole('button', { name: 'Dani, banca, no puede. Mover' }))
      await user.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Quitar de la convocatoria' }))
      await waitFor(() =>
        expect(within(screen.getByRole('region', { name: 'No convocados' })).getByText('Dani')).toBeInTheDocument(),
      )

      await user.click(screen.getByRole('button', { name: 'Guardar convocatoria' }))
      expect(saveCallup).toHaveBeenCalledWith(
        'at-1',
        'm-1',
        [
          { userId: 'usr-1', role: 'titular' },
          { userId: 'usr-2', role: 'titular' },
          { userId: 'usr-3', role: 'banca' },
          { userId: 'usr-5', role: 'titular' },
        ],
        null,
      )
      await waitFor(() => expect(live()).toHaveTextContent('Convocatoria guardada.'))
      expect(screen.queryByText('Tienes cambios sin guardar.')).not.toBeInTheDocument()
    })

    it('con el partido propuesto avisa que se notificará cuando el rival acepte', async () => {
      vi.mocked(getMatch).mockResolvedValue({ ...MATCH, status: 'propuesto' })
      vi.mocked(getCallup).mockResolvedValue(makeCallup({ players: [], mine: null }))
      vi.mocked(saveCallup).mockResolvedValue(makeCallup())
      const { user } = renderCallup()

      expect(await screen.findByText('Les avisaremos cuando el rival acepte.')).toBeInTheDocument()
      expect(screen.getByText('Todavía no hay titulares.')).toBeInTheDocument()
      expect(screen.getByText('Nadie en la banca.')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Guardar convocatoria' }))
      await waitFor(() => expect(live()).toHaveTextContent('Convocatoria guardada. Les avisaremos cuando el rival acepte.'))
    })

    it('el capitán convocado responde lo suyo sin un segundo azul', async () => {
      vi.mocked(getCallup).mockResolvedValue(makeCallup())
      vi.mocked(respondCallup).mockResolvedValue(
        makeCallup({ mine: { role: 'titular', response: 'no_puedo' } }),
      )
      const { user } = renderCallup()

      const group = await screen.findByRole('group', { name: 'Tu respuesta' })
      expect(within(group).getByRole('button', { name: 'Voy' })).toHaveAttribute('aria-pressed', 'true')
      await user.click(within(group).getByRole('button', { name: 'No puedo' }))
      expect(respondCallup).toHaveBeenCalledWith('at-1', 'm-1', 'no_puedo', null)
      await waitFor(() => expect(within(group).getByRole('button', { name: 'No puedo' })).toHaveAttribute('aria-pressed', 'true'))
      expect(blueButtons()).toHaveLength(1)
    })

    it('guardar contra una convocatoria cerrada (409) la deja en solo lectura', async () => {
      vi.mocked(getCallup).mockResolvedValueOnce(makeCallup()).mockResolvedValue(makeCallup({ closed: true, canEdit: false }))
      vi.mocked(saveCallup).mockRejectedValue(new ApiError('cerrada', 409, [], 'http', 'CALLUP_CLOSED'))
      const { user } = renderCallup()

      await user.click(await screen.findByRole('button', { name: 'Guardar convocatoria' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(CLOSED_TEXT)
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Guardar convocatoria' })).not.toBeInTheDocument())
      expect(screen.queryByRole('button', { name: /Mover$/ })).not.toBeInTheDocument()
    })

    it('un error al guardar muestra el mensaje y conserva la lista', async () => {
      vi.mocked(getCallup).mockResolvedValue(makeCallup())
      vi.mocked(saveCallup).mockRejectedValue(new ApiError('No se pudo conectar con el servidor.', undefined, [], 'network'))
      const { user } = renderCallup()

      await user.click(await screen.findByRole('button', { name: 'Guardar convocatoria' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor.')
      expect(screen.getByRole('button', { name: 'Guardar convocatoria' })).toBeInTheDocument()
      expect(getCallup).toHaveBeenCalledTimes(1)
    })

    it('cerrada: las secciones se ven sin menú ni botón de guardar (backend: canEdit false, notConvened presente)', async () => {
      vi.mocked(getCallup).mockResolvedValue(makeCallup({ closed: true, canEdit: false }))
      renderCallup()

      expect(await screen.findByText(CLOSED_TEXT)).toBeInTheDocument()
      expect(screen.getByRole('group', { name: 'Caro, titular, sin responder' })).toBeInTheDocument()
      expect(screen.queryAllByRole('button')).toHaveLength(0)
    })
  })

  describe('carga, errores y dos equipos (AC1, AC8)', () => {
    it('muestra la carga mientras llegan partido y convocatoria', async () => {
      vi.mocked(getCallup).mockReturnValue(new Promise(() => {}))
      renderCallup()

      expect(await screen.findByRole('status', { name: 'Cargando convocatoria' })).toBeInTheDocument()
    })

    it('si la convocatoria responde 404 (backend sin SCRUM-226) hay error con "Reintentar" que vuelve a pedirla', async () => {
      vi.mocked(getCallup).mockRejectedValueOnce(new ApiError('No encontrado', 404)).mockResolvedValue(playerCallup())
      const { user } = renderCallup()

      expect(await screen.findByRole('heading', { level: 1, name: 'No pudimos cargar la convocatoria' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Partido/ })).toHaveAttribute('href', '/partidos/m-1')
      await user.click(screen.getByRole('button', { name: 'Reintentar' }))

      expect(await screen.findByRole('heading', { level: 1, name: 'Te convocaron para el sábado' })).toBeInTheDocument()
      expect(getCallup).toHaveBeenCalledTimes(2)
    })

    it('si el partido falla, "Reintentar" vuelve a pedir partido y convocatoria', async () => {
      vi.mocked(getMatch).mockRejectedValueOnce(new ApiError('Servidor caído', 500)).mockResolvedValue(MATCH)
      vi.mocked(getCallup).mockResolvedValue(playerCallup())
      const { user } = renderCallup()

      expect(await screen.findByText('Servidor caído')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Reintentar' }))
      expect(await screen.findByRole('heading', { level: 1, name: 'Te convocaron para el sábado' })).toBeInTheDocument()
      expect(getMatch).toHaveBeenCalledTimes(2)
    })

    it('partido inexistente o ajeno → "No encontramos este partido"', async () => {
      vi.mocked(getMatch).mockRejectedValue(new ApiError('No encontrado', 404))
      vi.mocked(getCallup).mockRejectedValue(new ApiError('No encontrado', 404))
      renderCallup()

      expect(await screen.findByRole('heading', { level: 1, name: 'No encontramos este partido' })).toBeInTheDocument()
    })

    it('400 TEAM_REQUIRED: ofrece elegir el equipo y manda su teamId; luego se puede ver la del otro', async () => {
      vi.mocked(getCallup).mockImplementation(async (_token, _match, teamId) => {
        if (!teamId) throw new ApiError('Falta teamId', 400, [], 'http', 'TEAM_REQUIRED')
        return teamId === 'team-2' ? makeCallup({ teamId: 'team-2', teamName: 'Leones' }) : playerCallup()
      })
      vi.mocked(saveCallup).mockResolvedValue(makeCallup({ teamId: 'team-2', teamName: 'Leones' }))
      const { user } = renderCallup()

      expect(await screen.findByRole('heading', { level: 1, name: '¿Con qué equipo?' })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Ver la de Leones' }))

      expect(await screen.findByText('Convocatoria · Leones')).toBeInTheDocument()
      expect(getCallup).toHaveBeenLastCalledWith('at-1', 'm-1', 'team-2', expect.any(AbortSignal))
      await user.click(screen.getByRole('button', { name: 'Guardar convocatoria' }))
      expect(saveCallup).toHaveBeenCalledWith('at-1', 'm-1', expect.any(Array), 'team-2')

      await user.click(screen.getByRole('button', { name: 'Ver la convocatoria de Halcones' }))
      expect(await screen.findByRole('heading', { level: 1, name: 'Te convocaron para el sábado' })).toBeInTheDocument()
      expect(getCallup).toHaveBeenLastCalledWith('at-1', 'm-1', 'team-1', expect.any(AbortSignal))
    })

    it('si guardar responde TEAM_REQUIRED, vuelve a pedir el equipo', async () => {
      vi.mocked(getCallup).mockResolvedValue(makeCallup())
      vi.mocked(saveCallup).mockRejectedValue(new ApiError('Falta teamId', 400, [], 'http', 'TEAM_REQUIRED'))
      const { user } = renderCallup()

      await user.click(await screen.findByRole('button', { name: 'Guardar convocatoria' }))
      expect(await screen.findByRole('heading', { level: 1, name: '¿Con qué equipo?' })).toBeInTheDocument()
    })
  })
})
