import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import { teamInitials } from '../features/desafios/bandeja'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { logout, refresh } from '../services/auth'
import { getTeam, listTeams, archiveTeam } from '../services/teams'
import { makeAccessToken, makeTeamDetail, secondTeamSummary, teamSummary } from '../test/teams-fixtures'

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

function renderTeamsList() {
  const router = createMemoryRouter(routes, { initialEntries: ['/teams'] })
  return render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

describe('TeamsList (Mis equipos)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(refresh).mockResolvedValue({ accessToken: makeAccessToken() })
  })

  it('muestra el estado de carga mientras la API responde', async () => {
    vi.mocked(listTeams).mockReturnValue(new Promise(() => undefined))
    renderTeamsList()

    expect(await screen.findByRole('status', { name: 'Cargando tus equipos' })).toBeInTheDocument()
  })

  it('estado vacío: mensaje + CTA "Crear equipo" que navega a /teams/new (AC-F3)', async () => {
    const user = userEvent.setup()
    vi.mocked(listTeams).mockResolvedValue([])
    renderTeamsList()

    expect(
      await screen.findByText('Todavía no formas parte de ningún equipo'),
    ).toBeInTheDocument()

    await user.click(screen.getAllByRole('link', { name: 'Crear equipo' })[0])

    // SCRUM-221: "Crear equipo" en Pizarra (artboard `Crear-Equipo`).
    expect(await screen.findByRole('heading', { name: 'Arma tu equipo' })).toBeInTheDocument()
  })

  it('estado de error: banner con message del body + Reintentar re-consulta (AC-F3)', async () => {
    const user = userEvent.setup()
    vi.mocked(listTeams)
      .mockRejectedValueOnce(new ApiError('Sin conexión con el servidor', 503))
      .mockResolvedValueOnce([])
    renderTeamsList()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Sin conexión con el servidor')

    await user.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(listTeams).toHaveBeenCalledTimes(2)
    expect(await screen.findByText('Todavía no formas parte de ningún equipo')).toBeInTheDocument()
  })

  it('éxito: tarjetas con nombre, deporte, nº miembros y rol propio; tap → detalle (AC-F3)', async () => {
    const user = userEvent.setup()
    vi.mocked(listTeams).mockResolvedValue([teamSummary, secondTeamSummary])
    vi.mocked(getTeam).mockResolvedValue(makeTeamDetail())
    renderTeamsList()

    expect(await screen.findByText('Los Pumas')).toBeInTheDocument()
    expect(screen.getByText('Fútbol · 2 miembros')).toBeInTheDocument()
    expect(screen.getByText('Rápidos')).toBeInTheDocument()
    expect(screen.getByText('Básquetbol · 5 miembros')).toBeInTheDocument()
    expect(screen.getByText('Capitán')).toBeInTheDocument()
    expect(screen.getByText('Jugador')).toBeInTheDocument()

    // Lista semántica: un li por equipo, con el escudo (iniciales sin logo, imagen con logo).
    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(within(items[0]).getByText('LP')).toBeInTheDocument()
    expect(items[1].querySelector('img')).toHaveAttribute('src', 'https://cdn.example/rapidos.png')

    await user.click(screen.getByRole('link', { name: /Los Pumas/ }))

    expect(await screen.findByRole('heading', { name: 'Los Pumas' })).toBeInTheDocument()
    expect(getTeam).toHaveBeenCalledWith(makeAccessToken(), 'team-1', expect.anything())
  })

  it('401: limpia la sesión y el guard redirige al login (AC-F9)', async () => {
    vi.mocked(listTeams).mockRejectedValue(new ApiError('Sesión inválida o expirada', 401))
    vi.mocked(logout).mockResolvedValue(undefined)
    renderTeamsList()

    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('SCRUM-221 AC4: muestra el formato junto al deporte cuando existe ("Fútbol 7")', async () => {
    vi.mocked(listTeams).mockResolvedValue([
      { ...teamSummary, format: 'f7' },
      { ...teamSummary, id: 'team-3', name: 'Once Ideal', format: 'f11', memberCount: 1 },
      { ...teamSummary, id: 'team-4', name: 'Baby', format: 'f5', memberCount: 6 },
    ])
    renderTeamsList()

    expect(await screen.findByText('Fútbol 7 · 2 miembros')).toBeInTheDocument()
    expect(screen.getByText('Fútbol 11 · 1 miembro')).toBeInTheDocument()
    expect(screen.getByText('Fútbol 5 · 6 miembros')).toBeInTheDocument()
  })

  it.each([
    ['sin la clave (backend anterior)', {}],
    ['con format null', { format: null }],
    ['con un token desconocido', { format: 'f9' }],
  ])('SCRUM-221 AC5: equipo %s: solo el deporte, sin romper la tarjeta', async (_label, extra) => {
    vi.mocked(listTeams).mockResolvedValue([{ ...teamSummary, ...extra } as typeof teamSummary])
    renderTeamsList()

    expect(await screen.findByText('Fútbol · 2 miembros')).toBeInTheDocument()
    expect(screen.getByText('Los Pumas')).toBeInTheDocument()
  })

  it('SCRUM-221: un formato en un equipo que no es de fútbol se ignora', async () => {
    vi.mocked(listTeams).mockResolvedValue([{ ...secondTeamSummary, format: 'f7' }])
    renderTeamsList()

    expect(await screen.findByText('Básquetbol · 5 miembros')).toBeInTheDocument()
  })

  it('muestra las comunas del equipo de forma discreta en la tarjeta', async () => {
    vi.mocked(listTeams).mockResolvedValue([
      { ...teamSummary, comunas: [{ id: 'macul', nombre: 'Macul' }, { id: 'nunoa', nombre: 'Ñuñoa' }] },
    ])
    renderTeamsList()
    expect(await screen.findByText('Macul · Ñuñoa')).toBeInTheDocument()
  })

  it('singular "1 miembro" y escudo con iniciales cuando el logo falla (AC-5)', async () => {
    vi.mocked(listTeams).mockResolvedValue([{ ...secondTeamSummary, memberCount: 1 }])
    renderTeamsList()

    expect(await screen.findByText('Básquetbol · 1 miembro')).toBeInTheDocument()
    const img = screen.getByRole('list').querySelector('img')
    expect(img).not.toBeNull()
    fireEvent.error(img as HTMLImageElement)
    expect(screen.getByText(teamInitials('Rápidos'))).toBeInTheDocument()
    expect(screen.getByRole('list').querySelector('img')).toBeNull()
  })

  it('con equipos el botón "Crear equipo" va arriba y apunta a /teams/new; sin equipos solo el CTA del vacío (AC-3)', async () => {
    vi.mocked(listTeams).mockResolvedValue([teamSummary])
    const { unmount } = renderTeamsList()
    const top = await screen.findByRole('link', { name: 'Crear equipo' })
    expect(top).toHaveAttribute('href', '/teams/new')
    expect(screen.getAllByRole('link', { name: 'Crear equipo' })).toHaveLength(1)
    unmount()

    vi.mocked(listTeams).mockResolvedValue([])
    renderTeamsList()
    await screen.findByText('Todavía no formas parte de ningún equipo')
    expect(screen.getAllByRole('link', { name: 'Crear equipo' })).toHaveLength(1)
  })

  it('usa solo el marcado Pizarra: sin clases del sistema anterior (AC-1)', async () => {
    vi.mocked(listTeams).mockResolvedValue([teamSummary, secondTeamSummary])
    renderTeamsList()
    await screen.findByText('Los Pumas')

    const main = screen.getByRole('main')
    expect(main).toHaveClass('pz-app')
    const legacy = /(^|\s)(text-tiza|bg-superficie|rounded-cancha|shadow-pintada|text-asfalto|bg-cancha)(\s|$)/
    for (const el of [main, ...Array.from(main.querySelectorAll('[class]'))]) {
      expect(el.getAttribute('class')).not.toMatch(legacy)
    }
  })
})

describe('TeamsList · eliminar equipo desde la tarjeta', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(refresh).mockResolvedValue({ accessToken: makeAccessToken() })
  })

  it('el kebab solo aparece en las tarjetas donde soy capitán', async () => {
    vi.mocked(listTeams).mockResolvedValue([teamSummary, secondTeamSummary])
    renderTeamsList()

    await screen.findByText('Los Pumas')
    expect(screen.getByRole('button', { name: 'Opciones de Los Pumas' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Opciones de Rápidos' })).not.toBeInTheDocument()
  })

  it('confirmar elimina la tarjeta, anuncia el resultado y llama a la API', async () => {
    const user = userEvent.setup()
    vi.mocked(listTeams).mockResolvedValue([teamSummary, secondTeamSummary])
    vi.mocked(archiveTeam).mockResolvedValue(undefined)
    renderTeamsList()

    await screen.findByText('Los Pumas')
    await user.click(screen.getByRole('button', { name: 'Opciones de Los Pumas' }))
    await user.click(screen.getByRole('menuitem', { name: 'Eliminar equipo' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/Se cancelan los partidos propuestos/)).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Eliminar equipo' }))

    expect(archiveTeam).toHaveBeenCalledWith(makeAccessToken(), 'team-1')
    expect(await screen.findByText(/Eliminaste el equipo Los Pumas\./)).toBeInTheDocument()
    expect(screen.queryByText('Los Pumas')).not.toBeInTheDocument()
    // La tarjeta (y su kebab) desaparecen: el foco no debe caer en <body>.
    expect(document.body).not.toHaveFocus()
    expect(screen.getByText('Rápidos')).toBeInTheDocument()
  })

  it('409 con partido confirmado: banner accionable del backend y la tarjeta sigue', async () => {
    const user = userEvent.setup()
    const message =
      'El equipo tiene partidos confirmados próximos. Cancélalos (o pídele al organizador que los cancele) antes de archivarlo.'
    vi.mocked(listTeams).mockResolvedValue([teamSummary])
    vi.mocked(archiveTeam).mockRejectedValue(
      new ApiError(message, 409, [], 'http', 'TEAM_HAS_UPCOMING_MATCHES'),
    )
    renderTeamsList()

    await screen.findByText('Los Pumas')
    await user.click(screen.getByRole('button', { name: 'Opciones de Los Pumas' }))
    await user.click(screen.getByRole('menuitem', { name: 'Eliminar equipo' }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Eliminar equipo' }),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByText('Los Pumas')).toBeInTheDocument()
  })

  it('cancelar no llama a la API y deja la tarjeta', async () => {
    const user = userEvent.setup()
    vi.mocked(listTeams).mockResolvedValue([teamSummary])
    renderTeamsList()

    await screen.findByText('Los Pumas')
    await user.click(screen.getByRole('button', { name: 'Opciones de Los Pumas' }))
    await user.click(screen.getByRole('menuitem', { name: 'Eliminar equipo' }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancelar' }),
    )

    expect(archiveTeam).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Los Pumas')).toBeInTheDocument()
  })
})
