import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import { fetchMyAvailability, fetchTeamAvailability } from '../features/equipos/teamAvailability'
import type { TeamAvailability } from '../features/equipos/teamAvailability'
import { fetchMyCallup } from '../features/equipos/teamCallup'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { refresh } from '../services/auth'
import { listMatches } from '../services/matches'
import { getTeam } from '../services/teams'
import type { MemberView, TeamDetail as TeamDetailType } from '../services/teams'
import { makeMatch, matchPage } from '../test/matches-fixtures'
import { CAPTAIN_ID, PLAYER_ID, captainMember, makeAccessToken, makeTeamDetail, playerMember } from '../test/teams-fixtures'

/** SCRUM-230 · Detalle de equipo en Pizarra: panel del capitán y vista del jugador. */

vi.mock('../services/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  loginWithGoogle: vi.fn(),
  refresh: vi.fn(),
  logout: vi.fn(),
}))

vi.mock('../services/teams', () => ({
  listTeams: vi.fn(),
  getTeam: vi.fn(),
  createTeam: vi.fn(),
  updateTeam: vi.fn(),
  archiveTeam: vi.fn(),
  addMember: vi.fn(),
  changeRole: vi.fn(),
  removeMember: vi.fn(),
}))

vi.mock('../services/matches', () => ({
  listMatches: vi.fn(),
}))

vi.mock('../features/equipos/teamAvailability', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../features/equipos/teamAvailability')>()),
  fetchTeamAvailability: vi.fn(),
  fetchMyAvailability: vi.fn(),
}))

vi.mock('../features/equipos/teamCallup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../features/equipos/teamCallup')>()),
  fetchMyCallup: vi.fn(),
}))

const NOT_FOUND = new ApiError('No encontrado', 404)

type DetailWithFormat = TeamDetailType & { format?: string | null }

function member(id: string, name: string, role: MemberView['role'] = 'jugador'): MemberView {
  return { userId: id, role, joinedAt: '2026-10-10T00:00:00.000Z', user: { id, email: `${id}@example.com`, name } }
}

function renderAs(as: 'capitan' | 'jugador', detail: DetailWithFormat) {
  vi.mocked(refresh).mockResolvedValue({ accessToken: makeAccessToken(as === 'capitan' ? CAPTAIN_ID : PLAYER_ID) })
  vi.mocked(getTeam).mockResolvedValue(detail)
  const router = createMemoryRouter(routes, { initialEntries: ['/teams/team-1'] })
  return render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

function stepItem(text: RegExp): HTMLElement {
  const list = screen.getByRole('heading', { name: 'Listo para jugar' }).closest('section')
  expect(list).not.toBeNull()
  return within(list as HTMLElement).getByText(text).closest('li') as HTMLElement
}

function availability(): TeamAvailability {
  const slots = []
  for (let day = 1; day <= 7; day += 1) {
    for (const slot of ['manana', 'tarde', 'noche'] as const) {
      slots.push({ day, slot, count: day === 6 && slot === 'noche' ? 4 : day === 2 && slot === 'noche' ? 2 : 0 })
    }
  }
  return { membersTotal: 5, membersAnswered: 4, slots }
}

/** El jugador de los fixtures, sin correos (forma real del BE para un jugador, SCRUM-96). */
function playerDetail(overrides: Partial<DetailWithFormat> = {}): DetailWithFormat {
  const strip = (m: MemberView): MemberView => ({ ...m, user: { id: m.user.id, name: m.user.name } })
  return makeTeamDetail({ members: [strip(captainMember), strip(playerMember)], ...overrides })
}

describe('TeamDetail · panel del capitán (SCRUM-230)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(listMatches).mockResolvedValue(matchPage([]))
    vi.mocked(fetchTeamAvailability).mockRejectedValue(NOT_FOUND)
    vi.mocked(fetchMyAvailability).mockRejectedValue(NOT_FOUND)
    vi.mocked(fetchMyCallup).mockRejectedValue(NOT_FOUND)
  })

  it('AC2: "Listo para jugar" con datos reales (F7, 2 de 7, sin comuna, sin partidos)', async () => {
    renderAs('capitan', { ...makeTeamDetail(), format: 'f7' })

    expect(await screen.findByRole('heading', { name: 'Listo para jugar' })).toBeInTheDocument()
    expect(stepItem(/Equipo creado/)).toHaveTextContent('(hecho)')
    expect(stepItem(/Comuna definida/)).toHaveTextContent('(pendiente)')
    expect(stepItem(/Plantilla completa · 2 de 7/)).toHaveTextContent('(pendiente)')
    await waitFor(() => expect(listMatches).toHaveBeenCalledTimes(2))
    expect(stepItem(/Primer partido propuesto/)).toHaveTextContent('(pendiente)')
    expect(screen.getByText('1 de 4')).toBeInTheDocument()
  })

  it('AC2: con comuna, plantilla completa y un partido, los 4 pasos quedan hechos', async () => {
    const members = [
      captainMember,
      playerMember,
      member('u3', 'Caro'),
      member('u4', 'Dani'),
      member('u5', 'Eli'),
    ]
    vi.mocked(listMatches).mockResolvedValue(matchPage([makeMatch({ status: 'confirmado' })]))
    renderAs('capitan', { ...makeTeamDetail({ members, comunas: [{ id: 'pac', nombre: 'Pedro Aguirre Cerda' }] }), format: 'f5' })

    expect(await screen.findByText('Comuna definida: Pedro Aguirre Cerda')).toBeInTheDocument()
    expect(await screen.findByText('4 de 4')).toBeInTheDocument()
    expect(stepItem(/Plantilla completa · 5 de 5/)).toHaveTextContent('(hecho)')
    expect(stepItem(/Primer partido propuesto/)).toHaveTextContent('(hecho)')
  })

  it('AC2: pizarra 2D con cupos libres que llevan a invitar por enlace', async () => {
    renderAs('capitan', { ...makeTeamDetail(), format: 'f7' })

    expect(await screen.findByRole('heading', { name: 'La pizarra' })).toBeInTheDocument()
    expect(screen.getByText('Pizarra Fútbol 7: 2 jugadores ubicados y 5 cupos libres.')).toBeInTheDocument()
    const cupos = screen.getAllByRole('link', { name: /^Cupo libre \d de 5: invitar por enlace$/ })
    expect(cupos).toHaveLength(5)
    for (const cupo of cupos) expect(cupo).toHaveAttribute('href', '/teams/team-1/invitar')
  })

  it('AC2: un solo botón azul por vista ("Proponer partido") y zona de peligro', async () => {
    const { container } = renderAs('capitan', { ...makeTeamDetail(), format: 'f7' })

    await screen.findByRole('heading', { name: 'Zona de peligro' })
    const blues = container.querySelectorAll('.pzc-cta')
    expect(blues).toHaveLength(1)
    expect(blues[0]).toHaveTextContent('Proponer partido')
    expect(blues[0]).toHaveAttribute('href', '/partidos/nuevo?teamId=team-1')
    expect(screen.getByRole('button', { name: 'Eliminar equipo' })).toBeInTheDocument()
  })

  it('AC2: próximos partidos del equipo con enlace al detalle; los de otros equipos no salen', async () => {
    vi.mocked(listMatches).mockResolvedValue(
      matchPage([
        makeMatch({ id: 'm-1', status: 'confirmado' }),
        makeMatch({
          id: 'm-otro',
          teams: [
            { id: 'team-9', name: 'Otro', sport: 'futbol', logoUrl: null, side: 'proponente' },
            { id: 'team-8', name: 'Ajeno', sport: 'futbol', logoUrl: null, side: 'rival' },
          ],
        }),
      ]),
    )
    renderAs('capitan', makeTeamDetail())

    const link = await screen.findByRole('link', { name: /vs Leones/ })
    expect(link).toHaveAttribute('href', '/partidos/m-1')
    expect(link).toHaveTextContent('Confirmado')
    expect(screen.queryByRole('link', { name: /vs Ajeno/ })).not.toBeInTheDocument()
    // `from` = ahora para los próximos; la segunda consulta (sin `from`) responde "¿tuvo algún partido?".
    expect(vi.mocked(listMatches).mock.calls[0][1]).toMatchObject({ scope: 'all', limit: 50 })
    expect(vi.mocked(listMatches).mock.calls[0][1].from).toEqual(expect.any(String))
    expect(vi.mocked(listMatches).mock.calls[1][1]).toEqual({ scope: 'all', limit: 50 })
  })

  it('AC6: próximos partidos vacío y error con Reintentar', async () => {
    const user = userEvent.setup()
    vi.mocked(listMatches).mockRejectedValue(new ApiError('Falla', 500))
    renderAs('capitan', makeTeamDetail())

    expect(await screen.findByText('No pudimos cargar los partidos.')).toBeInTheDocument()
    vi.mocked(listMatches).mockResolvedValue(matchPage([]))
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByText('Aún no hay partidos. Desafía a un equipo de tu comuna.')).toBeInTheDocument()
    expect(listMatches).toHaveBeenCalledTimes(4)
  })

  it('AC3: con disponibilidad del equipo muestra el conteo por día y franja', async () => {
    vi.mocked(fetchTeamAvailability).mockResolvedValue(availability())
    renderAs('capitan', makeTeamDetail())

    expect(await screen.findByRole('heading', { name: 'Disponibilidad del equipo' })).toBeInTheDocument()
    expect(screen.getByText(/4 de 5 miembros marcaron/)).toBeInTheDocument()
    expect(screen.getByText('Más gente: sábado noche (4)')).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Jugadores disponibles por día y franja' })
    const noche = within(table).getByRole('row', { name: /Noche/ })
    expect(within(noche).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['0', '2', '0', '0', '0', '4', '0'])
    expect(fetchTeamAvailability).toHaveBeenCalledWith(makeAccessToken(CAPTAIN_ID), 'team-1', expect.any(AbortSignal))
  })

  it('AC3: si la disponibilidad responde 404 o falla, el bloque no se muestra y el resto sigue', async () => {
    vi.mocked(fetchTeamAvailability).mockRejectedValue(new ApiError('Falla', 500))
    renderAs('capitan', makeTeamDetail())

    expect(await screen.findByRole('heading', { name: 'Listo para jugar' })).toBeInTheDocument()
    await waitFor(() => expect(fetchTeamAvailability).toHaveBeenCalled())
    expect(screen.queryByRole('heading', { name: 'Disponibilidad del equipo' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Plantilla' })).toBeInTheDocument()
  })

  it('AC5: fútbol sin formato → sin cupos, texto neutro y plantilla sin "N de M"', async () => {
    renderAs('capitan', { ...makeTeamDetail(), format: null })

    expect(
      await screen.findByText('Cuando el equipo tenga formato (Fútbol 5, 7 u 11) verás aquí sus cupos de titulares.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Cupo libre/ })).not.toBeInTheDocument()
    expect(stepItem(/Plantilla armada · 2 miembros/)).toHaveTextContent('(hecho)')
    expect(screen.queryByText(/ de 7/)).not.toBeInTheDocument()
  })

  it('AC5: otro deporte (aunque llegue un formato) → sin pizarra', async () => {
    renderAs('capitan', { ...makeTeamDetail({ sport: 'basquetbol' }), format: 'f7' })

    expect(await screen.findByRole('heading', { name: 'Listo para jugar' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'La pizarra' })).not.toBeInTheDocument()
    expect(stepItem(/Plantilla armada/)).toBeInTheDocument()
  })

  it('"Juega en": el capitán abre la edición desde "Editar comunas"', async () => {
    const user = userEvent.setup()
    renderAs('capitan', makeTeamDetail({ comunas: [{ id: 'pac', nombre: 'Pedro Aguirre Cerda' }] }))

    expect(await screen.findByRole('list', { name: 'Comunas' })).toHaveTextContent('Pedro Aguirre Cerda')
    await user.click(screen.getByRole('button', { name: 'Editar comunas' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('archivado: la pizarra no ofrece cupos para invitar', async () => {
    renderAs('capitan', { ...makeTeamDetail({ archived: true }), format: 'f7' })

    expect(await screen.findByRole('heading', { name: 'La pizarra' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Cupo libre/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Zona de peligro' })).not.toBeInTheDocument()
  })
})

describe('TeamDetail · vista del jugador (SCRUM-230)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(listMatches).mockResolvedValue(matchPage([]))
    vi.mocked(fetchTeamAvailability).mockRejectedValue(NOT_FOUND)
    vi.mocked(fetchMyAvailability).mockRejectedValue(NOT_FOUND)
    vi.mocked(fetchMyCallup).mockRejectedValue(NOT_FOUND)
  })

  it('AC4: próximo partido con su convocatoria y acceso a responder', async () => {
    vi.mocked(listMatches).mockResolvedValue(matchPage([makeMatch({ id: 'm-7', status: 'confirmado' })]))
    vi.mocked(fetchMyCallup).mockResolvedValue({
      closed: false,
      mine: { role: 'titular', response: 'voy' },
      counts: { voy: 3, convened: 7 },
    })
    renderAs('jugador', playerDetail())

    expect(await screen.findByText('vs Leones')).toBeInTheDocument()
    expect(await screen.findByText('Tu puesto: Titular')).toBeInTheDocument()
    expect(screen.getByText('Confirmaste que vas')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Cambiar mi respuesta' })).toHaveAttribute('href', '/partidos/m-7/convocatoria')
    expect(screen.getByRole('link', { name: 'Ver partido' })).toHaveAttribute('href', '/partidos/m-7')
    expect(fetchMyCallup).toHaveBeenCalledWith(makeAccessToken(PLAYER_ID), 'm-7', 'team-1', expect.any(AbortSignal))
  })

  it('AC4: convocado sin responder → "Responder convocatoria"', async () => {
    vi.mocked(listMatches).mockResolvedValue(matchPage([makeMatch({ id: 'm-7' })]))
    vi.mocked(fetchMyCallup).mockResolvedValue({
      closed: false,
      mine: { role: 'banca', response: null },
      counts: { voy: 0, convened: 8 },
    })
    renderAs('jugador', playerDetail())

    expect(await screen.findByText('Tu puesto: Banca')).toBeInTheDocument()
    expect(screen.getByText('Aún no respondes')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Responder convocatoria' })).toBeInTheDocument()
  })

  it('AC4: si la convocatoria no responde, solo el partido y el enlace a la convocatoria', async () => {
    vi.mocked(listMatches).mockResolvedValue(matchPage([makeMatch({ id: 'm-7' })]))
    renderAs('jugador', playerDetail())

    const link = await screen.findByRole('link', { name: 'Ver convocatoria' })
    expect(link).toHaveAttribute('href', '/partidos/m-7/convocatoria')
    expect(screen.queryByText(/Tu puesto/)).not.toBeInTheDocument()
  })

  it('AC4: sin partidos por jugar → estado vacío', async () => {
    renderAs('jugador', playerDetail())

    expect(await screen.findByText('Tu equipo todavía no tiene partidos por jugar.')).toBeInTheDocument()
    expect(fetchMyCallup).not.toHaveBeenCalled()
  })

  it('AC4: "Mi disponibilidad" con resumen y acceso a editarla', async () => {
    vi.mocked(fetchMyAvailability).mockResolvedValue({
      slots: [
        { day: 2, slot: 'noche' },
        { day: 4, slot: 'noche' },
        { day: 6, slot: 'manana' },
        { day: 6, slot: 'tarde' },
        { day: 6, slot: 'noche' },
      ],
      updatedAt: '2026-11-18T00:00:00.000Z',
    })
    renderAs('jugador', playerDetail())

    expect(await screen.findByText('Mar y jue noche · sáb todo el día')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Editar mi disponibilidad' })).toHaveAttribute('href', '/disponibilidad')
  })

  it('AC4: mi disponibilidad falla → invitación neutra, sin romper la vista', async () => {
    renderAs('jugador', playerDetail())

    expect(await screen.findByText('Cuéntale a tu equipo cuándo puedes jugar.')).toBeInTheDocument()
  })

  it('AC4: sin correos, sin acciones de gestión y sin pedir la disponibilidad del equipo', async () => {
    const { container } = renderAs('jugador', makeTeamDetail({ comunas: [{ id: 'sm', nombre: 'San Miguel' }] }))

    expect(await screen.findByRole('heading', { name: 'Plantilla' })).toBeInTheDocument()
    expect(screen.queryByText(/@example\.com/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Hacer capitán|Quitar|Agregar jugador|Eliminar equipo/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Cupo libre|Invitar por enlace|Proponer partido/ })).not.toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Comunas' })).toHaveTextContent('San Miguel')
    expect(fetchTeamAvailability).not.toHaveBeenCalled()
    const blues = container.querySelectorAll('.pzc-cta')
    expect(blues).toHaveLength(1)
    expect(blues[0]).toHaveTextContent('Ver el muro')
  })
})
