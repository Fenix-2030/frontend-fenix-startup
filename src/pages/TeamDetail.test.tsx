import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { logout, refresh } from '../services/auth'
import { fetchMyAvailability, fetchTeamAvailability } from '../features/equipos/teamAvailability'
import { fetchMyCallup } from '../features/equipos/teamCallup'
import { listMatches } from '../services/matches'
import {
  addMember,
  archiveTeam,
  changeRole,
  getTeam,
  listTeams,
  removeMember,
  updateTeam,
} from '../services/teams'
import type { TeamDetail as TeamDetailType } from '../services/teams'
import {
  CAPTAIN_ID,
  PLAYER_ID,
  captainMember,
  makeAccessToken,
  makeTeamDetail,
  playerMember,
  teamSummary,
} from '../test/teams-fixtures'
import { matchPage } from '../test/matches-fixtures'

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

const SELF_TOOLTIP = 'No puedes cambiarte ni quitarte a ti mismo'

function renderDetail(as: 'capitan' | 'jugador' = 'capitan', detail?: TeamDetailType) {
  const token = makeAccessToken(as === 'capitan' ? CAPTAIN_ID : PLAYER_ID)
  vi.mocked(refresh).mockResolvedValue({ accessToken: token })
  vi.mocked(getTeam).mockResolvedValue(detail ?? makeTeamDetail())
  const router = createMemoryRouter(routes, { initialEntries: ['/teams/team-1'] })
  return render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

function memberRow(email: string): HTMLElement {
  const row = screen.getByText(email).closest('li')
  expect(row).not.toBeNull()
  return row as HTMLElement
}

/** Forma real del BE (SCRUM-96) para un jugador: miembros sin la clave `email`. */
function playerView(): TeamDetailType {
  const strip = (m: (typeof captainMember)): typeof captainMember => ({
    ...m,
    user: { id: m.user.id, name: m.user.name },
  })
  return makeTeamDetail({ members: [strip(captainMember), strip(playerMember)] })
}

describe('TeamDetail (Detalle de equipo)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // SCRUM-230: datos secundarios del panel. Por defecto sin partidos y los endpoints nuevos en 404.
    vi.mocked(listMatches).mockResolvedValue(matchPage([]))
    vi.mocked(fetchTeamAvailability).mockRejectedValue(NOT_FOUND)
    vi.mocked(fetchMyAvailability).mockRejectedValue(NOT_FOUND)
    vi.mocked(fetchMyCallup).mockRejectedValue(NOT_FOUND)
  })

  it('muestra el estado de carga mientras la API responde', async () => {
    vi.mocked(refresh).mockResolvedValue({ accessToken: makeAccessToken() })
    vi.mocked(getTeam).mockReturnValue(new Promise(() => undefined))
    const router = createMemoryRouter(routes, { initialEntries: ['/teams/team-1'] })
    render(
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>,
    )

    expect(await screen.findByRole('status', { name: 'Cargando equipo' })).toBeInTheDocument()
  })

  it('AC-F9: 404 (no miembro) muestra "No tienes acceso a este equipo" sin crash', async () => {
    vi.mocked(refresh).mockResolvedValue({ accessToken: makeAccessToken() })
    vi.mocked(getTeam).mockRejectedValue(new ApiError('Equipo no encontrado', 404))
    const router = createMemoryRouter(routes, { initialEntries: ['/teams/team-1'] })
    render(
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>,
    )

    expect(await screen.findByText('No tienes acceso a este equipo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
  })

  it('error 500 muestra el message del body', async () => {
    vi.mocked(refresh).mockResolvedValue({ accessToken: makeAccessToken() })
    vi.mocked(getTeam).mockRejectedValue(new ApiError('Falla interna', 500))
    const router = createMemoryRouter(routes, { initialEntries: ['/teams/team-1'] })
    render(
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>,
    )

    expect(await screen.findByText('Falla interna')).toBeInTheDocument()
  })

  it('AC-F4 capitán: header con escudo/rol y TODAS las acciones visibles', async () => {
    renderDetail('capitan')

    expect(await screen.findByRole('heading', { name: 'Los Pumas' })).toBeInTheDocument()
    expect(screen.getByText('Fútbol · 2 miembros')).toBeInTheDocument()
    expect(screen.getByText('Eres capitán')).toBeInTheDocument()
    // Rol de cada miembro en su fila de la plantilla.
    expect(within(memberRow('ana@example.com')).getByText('Capitán')).toBeInTheDocument()
    expect(within(memberRow('bob@example.com')).getByText('Jugador')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agregar jugador' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar equipo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Eliminar equipo' })).toBeInTheDocument()
    // SCRUM-32: el capitán propone partidos con su equipo preseleccionado.
    expect(screen.getByRole('link', { name: 'Proponer partido' })).toHaveAttribute(
      'href',
      '/partidos/nuevo?teamId=team-1',
    )
    // SCRUM-194: el capitán entra a "Suma a tu gente" (invitar por enlace).
    expect(screen.getByRole('link', { name: 'Invitar por enlace' })).toHaveAttribute('href', '/teams/team-1/invitar')
    expect(screen.getByText('ana@example.com')).toBeInTheDocument()
    expect(screen.getByText('bob@example.com')).toBeInTheDocument()
    // Acciones por miembro (desktop inline): Hacer capitán y Quitar por cada miembro.
    expect(screen.getAllByRole('button', { name: 'Hacer capitán' })).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'Quitar' })).toHaveLength(2)
  })

  it('AC-F4 jugador: ve la plantilla (capitán marcado) pero NINGUNA acción del capitán', async () => {
    renderDetail('jugador', playerView())

    expect(await screen.findByText('Bob')).toBeInTheDocument()
    expect(screen.getByText('Fútbol · 2 miembros')).toBeInTheDocument()
    expect(screen.getByText('Eres jugador')).toBeInTheDocument()
    expect(screen.getByText(', capitán')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Agregar jugador' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Proponer partido' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Invitar por enlace' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar equipo' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar comunas' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Eliminar equipo' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Hacer capitán' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Quitar' })).not.toBeInTheDocument()
  })

  it('SCRUM-110 AC-1: jugador sin email en miembros ve los nombres, sin email ni "undefined"', async () => {
    renderDetail('jugador', playerView())

    expect(await screen.findByText('Bob')).toBeInTheDocument()
    expect(screen.getByText('Ana')).toBeInTheDocument()
    expect(screen.queryByText(/@example\.com/)).not.toBeInTheDocument()
    expect(screen.queryByText(/undefined/)).not.toBeInTheDocument()
  })

  it('SCRUM-110 AC-2: capitán con email ve el email de cada miembro', async () => {
    renderDetail('capitan')

    expect(await screen.findByText('ana@example.com')).toBeInTheDocument()
    expect(screen.getByText('bob@example.com')).toBeInTheDocument()
  })

  it('SCRUM-110 AC-3: jugador con email enviado por error del servidor NO lo ve', async () => {
    renderDetail('jugador')

    expect(await screen.findByText('Bob')).toBeInTheDocument()
    expect(screen.queryByText('ana@example.com')).not.toBeInTheDocument()
    expect(screen.queryByText('bob@example.com')).not.toBeInTheDocument()
  })

  it('AC-F6/F7: el capitán NO puede quitarse ni degradarse (controles deshabilitados + tooltip)', async () => {
    renderDetail('capitan')
    await screen.findByText('ana@example.com')

    const anaRow = memberRow('ana@example.com')
    expect(within(anaRow).getByRole('button', { name: 'Hacer capitán' })).toBeDisabled()
    expect(within(anaRow).getByRole('button', { name: 'Quitar' })).toBeDisabled()
    expect(within(anaRow).getAllByTitle(SELF_TOOLTIP).length).toBeGreaterThan(0)

    // Los controles de otro miembro (Bob) sí están habilitados.
    const bobRow = memberRow('bob@example.com')
    expect(within(bobRow).getByRole('button', { name: 'Hacer capitán' })).toBeEnabled()
    expect(within(bobRow).getByRole('button', { name: 'Quitar' })).toBeEnabled()
  })

  it('vacío (solo capitán): mensaje para invitar (AC-F3)', async () => {
    renderDetail('capitan', makeTeamDetail({ members: [captainMember] }))

    expect(
      await screen.findByText('Todavía no hay otros miembros. Agrega jugadores para armar tu equipo.'),
    ).toBeInTheDocument()
  })

  it('AC-F5 agregar: email inválido → error del cliente sin llamar a la API', async () => {
    const user = userEvent.setup()
    renderDetail('capitan')

    await user.click(await screen.findByRole('button', { name: 'Agregar jugador' }))
    await user.type(screen.getByLabelText('Email del jugador'), 'no-es-email')
    await user.click(screen.getByRole('button', { name: 'Agregar' }))

    expect(await screen.findByText('El email es inválido')).toBeInTheDocument()
    expect(addMember).not.toHaveBeenCalled()
  })

  it('AC-F5 agregar: 409 ya miembro → muestra el message del body en el modal', async () => {
    const user = userEvent.setup()
    vi.mocked(addMember).mockRejectedValue(
      new ApiError('El usuario ya es miembro del equipo', 409),
    )
    renderDetail('capitan')

    await user.click(await screen.findByRole('button', { name: 'Agregar jugador' }))
    await user.type(screen.getByLabelText('Email del jugador'), 'bob@example.com')
    await user.click(screen.getByRole('button', { name: 'Agregar' }))

    expect(await screen.findByText('El usuario ya es miembro del equipo')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Agregar jugador' })).toBeInTheDocument()
  })

  it('AC-F5 agregar: 404 email no registrado → muestra el message del body', async () => {
    const user = userEvent.setup()
    vi.mocked(addMember).mockRejectedValue(
      new ApiError('No existe un usuario registrado con ese email', 404),
    )
    renderDetail('capitan')

    await user.click(await screen.findByRole('button', { name: 'Agregar jugador' }))
    await user.type(screen.getByLabelText('Email del jugador'), 'nadie@example.com')
    await user.click(screen.getByRole('button', { name: 'Agregar' }))

    expect(
      await screen.findByText('No existe un usuario registrado con ese email'),
    ).toBeInTheDocument()
  })

  it('AC-F5 agregar exitoso: refetch del detalle y el miembro nuevo aparece', async () => {
    const user = userEvent.setup()
    vi.mocked(addMember).mockResolvedValue({
      userId: 'usr-3',
      role: 'jugador',
      joinedAt: '2026-10-10T00:00:00.000Z',
      user: { id: 'usr-3', email: 'caro@example.com', name: 'Caro' },
    })
    vi.mocked(getTeam)
      .mockResolvedValueOnce(makeTeamDetail())
      .mockResolvedValueOnce(
        makeTeamDetail({
          members: [
            captainMember,
            playerMember,
            {
              userId: 'usr-3',
              role: 'jugador',
              joinedAt: '2026-10-10T00:00:00.000Z',
              user: { id: 'usr-3', email: 'caro@example.com', name: 'Caro' },
            },
          ],
        }),
      )
    renderDetail('capitan')

    await user.click(await screen.findByRole('button', { name: 'Agregar jugador' }))
    await user.type(screen.getByLabelText('Email del jugador'), 'caro@example.com')
    await user.click(screen.getByRole('button', { name: 'Agregar' }))

    expect(addMember).toHaveBeenCalledWith(
      makeAccessToken(CAPTAIN_ID),
      'team-1',
      'caro@example.com',
    )
    expect(await screen.findByText('caro@example.com')).toBeInTheDocument()
    expect(getTeam).toHaveBeenCalledTimes(2)
  })

  it('AC-F6 promover: confirmación con advertencia y tras 200 un solo capitán', async () => {
    const user = userEvent.setup()
    vi.mocked(changeRole).mockResolvedValue(
      makeTeamDetail({
        members: [
          { ...captainMember, role: 'jugador' },
          { ...playerMember, role: 'capitan' },
        ],
      }),
    )
    renderDetail('capitan')

    await screen.findByText('bob@example.com')
    const bobRow = memberRow('bob@example.com')
    await user.click(within(bobRow).getByRole('button', { name: 'Hacer capitán' }))

    expect(
      await screen.findByRole('dialog', { name: 'Transferir capitanía' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/El capitán actual pasará a jugador/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Transferir' }))

    expect(changeRole).toHaveBeenCalledWith(makeAccessToken(CAPTAIN_ID), 'team-1', PLAYER_ID, 'capitan')
    expect(await screen.findByText('Eres jugador')).toBeInTheDocument()
    // Invariante UI: un solo capitán (el promovido): la marca va junto a Bob, no junto a Ana.
    expect(screen.getAllByText(', capitán')).toHaveLength(1)
    expect(screen.getByText('Bob').closest('li')).toHaveTextContent('Bob (C), capitán')
    // Tras ceder la capitanía el viewer pasa a jugador: ya no ve emails ni acciones (SCRUM-110).
    expect(screen.queryByText('bob@example.com')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Agregar jugador' })).not.toBeInTheDocument()
  })

  it('AC-F7 quitar: confirmación y tras 204 el miembro desaparece', async () => {
    const user = userEvent.setup()
    vi.mocked(removeMember).mockResolvedValue(undefined)
    renderDetail('capitan')

    await screen.findByText('bob@example.com')
    const bobRow = memberRow('bob@example.com')
    await user.click(within(bobRow).getByRole('button', { name: 'Quitar' }))

    const dialog = await screen.findByRole('dialog', { name: 'Quitar miembro' })
    expect(within(dialog).getByText('¿Quitar a Bob del equipo?')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Quitar' }))

    expect(removeMember).toHaveBeenCalledWith(makeAccessToken(CAPTAIN_ID), 'team-1', PLAYER_ID)
    expect(screen.queryByText('bob@example.com')).not.toBeInTheDocument()
  })

  it('AC-F8 editar: PATCH y el detalle se actualiza con la respuesta 200', async () => {
    const user = userEvent.setup()
    vi.mocked(updateTeam).mockResolvedValue(
      makeTeamDetail({ name: 'Nuevo nombre', sport: 'basquetbol' }),
    )
    renderDetail('capitan')

    await user.click(await screen.findByRole('button', { name: 'Editar equipo' }))
    const nameInput = screen.getByLabelText('Nombre del equipo')
    await user.clear(nameInput)
    await user.type(nameInput, 'Nuevo nombre')
    await user.selectOptions(screen.getByLabelText('Deporte'), 'basquetbol')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(updateTeam).toHaveBeenCalledWith(makeAccessToken(CAPTAIN_ID), 'team-1', {
      name: 'Nuevo nombre',
      sport: 'basquetbol',
      logoUrl: null,
    })
    expect(await screen.findByRole('heading', { name: 'Nuevo nombre' })).toBeInTheDocument()
    expect(screen.getByText('Básquetbol · 2 miembros')).toBeInTheDocument()
    expect(screen.getByText('Eres capitán')).toBeInTheDocument()
  })

  it('SCRUM-221: la cabecera muestra el formato junto al deporte cuando existe', async () => {
    renderDetail('capitan', makeTeamDetail({ format: 'f5' }))

    expect(await screen.findByText('Fútbol 5 · 2 miembros')).toBeInTheDocument()
  })

  it('SCRUM-221 AC3: el capitán cambia el formato en "Editar equipo" y el detalle se actualiza', async () => {
    const user = userEvent.setup()
    vi.mocked(updateTeam).mockResolvedValue(makeTeamDetail({ format: 'f11' }))
    renderDetail('capitan', makeTeamDetail({ format: 'f7' }))

    // SCRUM-230: en Pizarra el botón se llama "Editar equipo" (artboard Gestion-Movil).
    await user.click(await screen.findByRole('button', { name: 'Editar equipo' }))
    const group = screen.getByRole('radiogroup', { name: '¿Qué juegan?' })
    expect(within(group).getByRole('radio', { name: 'F7 7 por lado' })).toBeChecked()
    await user.click(within(group).getByRole('radio', { name: 'F11 11 por lado' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(updateTeam).toHaveBeenCalledWith(makeAccessToken(CAPTAIN_ID), 'team-1', {
      name: 'Los Pumas',
      sport: 'futbol',
      logoUrl: null,
      format: 'f11',
    })
    expect(await screen.findByText('Fútbol 11 · 2 miembros')).toBeInTheDocument()
    // SCRUM-230: el panel usa el formato guardado (pizarra y "Listo para jugar").
    expect(screen.getByText('Pizarra Fútbol 11: 2 jugadores ubicados y 9 cupos libres.')).toBeInTheDocument()
    expect(screen.getByText(/Plantilla completa · 2 de 11/)).toBeInTheDocument()
  })

  it('SCRUM-221 AC3: un jugador no tiene "Editar" (no puede cambiar el formato)', async () => {
    renderDetail('jugador', { ...playerView(), format: 'f7' })

    expect(await screen.findByText('Fútbol 7 · 2 miembros')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Editar/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('radiogroup', { name: '¿Qué juegan?' })).not.toBeInTheDocument()
  })

  it('AC-F8 eliminar: confirmación explícita, 204 y navega a /teams', async () => {
    const user = userEvent.setup()
    vi.mocked(archiveTeam).mockResolvedValue(undefined)
    vi.mocked(listTeams).mockResolvedValue([teamSummary])
    renderDetail('capitan')

    await user.click(await screen.findByRole('button', { name: 'Eliminar equipo' }))

    expect(await screen.findByRole('dialog', { name: 'Eliminar equipo' })).toBeInTheDocument()
    expect(
      screen.getByText('El equipo se archivará y no aparecerá en tu lista.'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Eliminar' }))

    expect(archiveTeam).toHaveBeenCalledWith(makeAccessToken(CAPTAIN_ID), 'team-1')
    expect(await screen.findByRole('heading', { name: 'Mis equipos' })).toBeInTheDocument()
  })

  it('401 en la carga del detalle: limpia sesión y redirige al login', async () => {
    vi.mocked(refresh).mockResolvedValue({ accessToken: makeAccessToken() })
    vi.mocked(getTeam).mockRejectedValue(new ApiError('Sesión inválida o expirada', 401))
    vi.mocked(logout).mockResolvedValue(undefined)
    const router = createMemoryRouter(routes, { initialEntries: ['/teams/team-1'] })
    render(
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>,
    )

    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('AC-F9 401 al agregar miembro: limpia sesión y redirige al login (B1)', async () => {
    const user = userEvent.setup()
    vi.mocked(addMember).mockRejectedValue(new ApiError('Sesión inválida o expirada', 401))
    vi.mocked(logout).mockResolvedValue(undefined)
    renderDetail('capitan')

    await user.click(await screen.findByRole('button', { name: 'Agregar jugador' }))
    await user.type(screen.getByLabelText('Email del jugador'), 'bob@example.com')
    await user.click(screen.getByRole('button', { name: 'Agregar' }))

    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('AC-F9 401 al editar equipo: limpia sesión y redirige al login (B1)', async () => {
    const user = userEvent.setup()
    vi.mocked(updateTeam).mockRejectedValue(new ApiError('Sesión inválida o expirada', 401))
    vi.mocked(logout).mockResolvedValue(undefined)
    renderDetail('capitan')

    await user.click(await screen.findByRole('button', { name: 'Editar equipo' }))
    await user.type(screen.getByLabelText('Nombre del equipo'), 'X')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('S1: error de acción del capitán cierra el confirm y muestra el banner', async () => {
    const user = userEvent.setup()
    vi.mocked(removeMember).mockRejectedValue(new ApiError('No se pudo quitar al miembro', 403))
    renderDetail('capitan')

    await screen.findByText('bob@example.com')
    const bobRow = memberRow('bob@example.com')
    await user.click(within(bobRow).getByRole('button', { name: 'Quitar' }))

    const dialog = await screen.findByRole('dialog', { name: 'Quitar miembro' })
    await user.click(within(dialog).getByRole('button', { name: 'Quitar' }))

    // El confirm se cierra para que el error quede visible (no detrás del overlay z-50).
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await screen.findByText('No se pudo quitar al miembro')).toBeInTheDocument()
  })

  describe('D2 (SCRUM-44): retorno del foco al cerrar el confirm', () => {
    async function abrirDesdeKebab(item: 'Quitar' | 'Hacer capitán') {
      const user = userEvent.setup()
      renderDetail('capitan')
      await screen.findByText('bob@example.com')
      const kebab = within(memberRow('bob@example.com')).getByRole('button', {
        name: 'Opciones de Bob',
      })
      await user.click(kebab)
      await user.click(screen.getByRole('menuitem', { name: item }))
      return { user, kebab }
    }

    it('mobile kebab: Cancelar devuelve el foco al kebab del miembro', async () => {
      const { user, kebab } = await abrirDesdeKebab('Quitar')
      const dialog = await screen.findByRole('dialog', { name: 'Quitar miembro' })

      await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(kebab).toHaveFocus()
    })

    it('mobile kebab: Escape devuelve el foco al kebab del miembro', async () => {
      const { user, kebab } = await abrirDesdeKebab('Hacer capitán')
      await screen.findByRole('dialog', { name: 'Transferir capitanía' })

      await user.keyboard('{Escape}')

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(kebab).toHaveFocus()
    })

    it('mobile kebab: confirmar con error devuelve el foco al kebab', async () => {
      vi.mocked(removeMember).mockRejectedValue(new ApiError('No se pudo quitar al miembro', 403))
      const { user, kebab } = await abrirDesdeKebab('Quitar')
      const dialog = await screen.findByRole('dialog', { name: 'Quitar miembro' })

      await user.click(within(dialog).getByRole('button', { name: 'Quitar' }))

      expect(await screen.findByText('No se pudo quitar al miembro')).toBeInTheDocument()
      expect(kebab).toHaveFocus()
    })

    it('mobile kebab: quitar con éxito lleva el foco al encabezado "Plantilla"', async () => {
      vi.mocked(removeMember).mockResolvedValue(undefined)
      const { user } = await abrirDesdeKebab('Quitar')
      const dialog = await screen.findByRole('dialog', { name: 'Quitar miembro' })

      await user.click(within(dialog).getByRole('button', { name: 'Quitar' }))

      await waitFor(() => expect(screen.queryByText('bob@example.com')).not.toBeInTheDocument())
      expect(screen.getByRole('heading', { name: 'Plantilla' })).toHaveFocus()
      expect(document.activeElement).not.toBe(document.body)
    })

    it('mobile kebab: transferir con éxito (ya sin acciones) lleva el foco al encabezado', async () => {
      vi.mocked(changeRole).mockResolvedValue(
        makeTeamDetail({
          members: [
            { ...captainMember, role: 'jugador' },
            { ...playerMember, role: 'capitan' },
          ],
        }),
      )
      const { user } = await abrirDesdeKebab('Hacer capitán')
      await screen.findByRole('dialog', { name: 'Transferir capitanía' })

      await user.click(screen.getByRole('button', { name: 'Transferir' }))

      await waitFor(() =>
        expect(screen.queryByRole('button', { name: 'Opciones de Bob' })).not.toBeInTheDocument(),
      )
      expect(screen.getByRole('heading', { name: 'Plantilla' })).toHaveFocus()
    })

    it('desktop inline: Cancelar devuelve el foco al botón que abrió el confirm', async () => {
      const user = userEvent.setup()
      renderDetail('capitan')
      await screen.findByText('bob@example.com')
      const quitar = within(memberRow('bob@example.com')).getByRole('button', { name: 'Quitar' })

      await user.click(quitar)
      const dialog = await screen.findByRole('dialog', { name: 'Quitar miembro' })
      await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

      expect(quitar).toHaveFocus()
    })

    it('desktop inline: Escape tras "Hacer capitán" devuelve el foco a ese botón', async () => {
      const user = userEvent.setup()
      renderDetail('capitan')
      await screen.findByText('bob@example.com')
      const promover = within(memberRow('bob@example.com')).getByRole('button', {
        name: 'Hacer capitán',
      })

      await user.click(promover)
      await screen.findByRole('dialog', { name: 'Transferir capitanía' })
      await user.keyboard('{Escape}')

      expect(promover).toHaveFocus()
    })

    it('desktop inline: quitar con éxito lleva el foco al encabezado "Plantilla"', async () => {
      const user = userEvent.setup()
      vi.mocked(removeMember).mockResolvedValue(undefined)
      renderDetail('capitan')
      await screen.findByText('bob@example.com')

      await user.click(within(memberRow('bob@example.com')).getByRole('button', { name: 'Quitar' }))
      const dialog = await screen.findByRole('dialog', { name: 'Quitar miembro' })
      await user.click(within(dialog).getByRole('button', { name: 'Quitar' }))

      await waitFor(() => expect(screen.queryByText('bob@example.com')).not.toBeInTheDocument())
      expect(screen.getByRole('heading', { name: 'Plantilla' })).toHaveFocus()
    })
  })

  it('S3: equipo archivado muestra badge y oculta TODAS las acciones del capitán', async () => {
    renderDetail('capitan', makeTeamDetail({ archived: true }))

    expect(await screen.findByText('Equipo archivado')).toBeInTheDocument()
    expect(screen.getByText('ana@example.com')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Agregar jugador' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar equipo' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar comunas' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Eliminar equipo' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Hacer capitán' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Quitar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Proponer partido' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Invitar por enlace' })).not.toBeInTheDocument()
  })

  it('AC-D4: el detalle muestra las comunas del equipo como chips', async () => {
    renderDetail('jugador', makeTeamDetail({ comunas: [{ id: 'macul', nombre: 'Macul' }, { id: 'nunoa', nombre: 'Ñuñoa' }] }))
    const list = await screen.findByRole('list', { name: 'Comunas' })
    expect(list).toHaveTextContent('Macul')
    expect(list).toHaveTextContent('Ñuñoa')
  })

  it('sin comunas no muestra la lista de chips', async () => {
    renderDetail('jugador')
    await screen.findByRole('heading', { level: 1, name: 'Los Pumas' })
    expect(screen.queryByRole('list', { name: 'Comunas' })).not.toBeInTheDocument()
  })
})
