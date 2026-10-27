import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import { AuthContext } from '../context/auth-context'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { logout, refresh } from '../services/auth'
import { createTeam, getTeam } from '../services/teams'
import type { TeamDetail } from '../services/teams'
import { getComunas } from '../services/comunas'
import { getMe } from '../services/users'
import type { Me } from '../services/users'
import { COMUNAS_FIXTURE, NUNOA, PROVIDENCIA, findReadyCombobox } from '../test/comunas-fixtures'
import { makeAccessToken, makeTeamDetail } from '../test/teams-fixtures'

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

vi.mock('../services/users', () => ({ getMe: vi.fn(), updateMyComunas: vi.fn() }))

vi.mock('../services/comunas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/comunas')>()),
  getComunas: vi.fn(),
  getCachedComunas: vi.fn(() => null),
}))

const me: Me = {
  id: 'usr-1',
  email: 'ana@example.com',
  nombre: 'Ana',
  createdAt: '2026-10-01T00:00:00.000Z',
  comunas: [],
}

function renderTeamsNew() {
  const router = createMemoryRouter(routes, { initialEntries: ['/teams/new'] })
  return render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

describe('TeamsNew (Crear equipo)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(refresh).mockResolvedValue({ accessToken: makeAccessToken() })
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
    vi.mocked(getMe).mockResolvedValue(me)
  })

  it('valida en el cliente: nombre vacío no llama a la API', async () => {
    const user = userEvent.setup()
    renderTeamsNew()
    await screen.findByLabelText('Nombre del equipo')

    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

    expect(await screen.findByText('Ingresa el nombre del equipo')).toBeInTheDocument()
    expect(createTeam).not.toHaveBeenCalled()
  })

  it('valida en el cliente: logoUrl inválida muestra error bajo el campo', async () => {
    const user = userEvent.setup()
    renderTeamsNew()
    await screen.findByLabelText('Nombre del equipo')

    await user.type(screen.getByLabelText('Nombre del equipo'), 'Los Pumas')
    await user.type(screen.getByLabelText('Logo del equipo (opcional)'), 'no-es-url')
    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

    expect(await screen.findByText('La URL del logo debe ser http:// o https://')).toBeInTheDocument()
    expect(createTeam).not.toHaveBeenCalled()
  })

  it('AC-F1: envío válido → POST /teams y navega al detalle del equipo creado', async () => {
    const user = userEvent.setup()
    vi.mocked(createTeam).mockResolvedValue(makeTeamDetail())
    vi.mocked(getTeam).mockResolvedValue(makeTeamDetail())
    renderTeamsNew()
    await screen.findByLabelText('Nombre del equipo')

    await user.type(screen.getByLabelText('Nombre del equipo'), '  Los Pumas  ')
    await user.selectOptions(screen.getByLabelText('Deporte'), 'basquetbol')
    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

    expect(await screen.findByRole('heading', { name: 'Los Pumas' })).toBeInTheDocument()
    expect(createTeam).toHaveBeenCalledWith(makeAccessToken(), {
      name: 'Los Pumas',
      sport: 'basquetbol',
      logoUrl: null,
    })
    expect(getTeam).toHaveBeenCalledWith(makeAccessToken(), 'team-1', expect.anything())
  })

  it('AC-F2: 400 con errors[] muestra el message del body bajo el campo y NO navega', async () => {
    const user = userEvent.setup()
    vi.mocked(createTeam).mockRejectedValue(
      new ApiError('Datos de equipo inválidos', 400, [
        { field: 'name', message: 'El nombre debe tener entre 1 y 60 caracteres' },
      ]),
    )
    renderTeamsNew()
    await screen.findByLabelText('Nombre del equipo')

    await user.type(screen.getByLabelText('Nombre del equipo'), 'Los Pumas')
    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

    expect(
      await screen.findByText('El nombre debe tener entre 1 y 60 caracteres'),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Crear equipo' })).toBeInTheDocument()
    expect(getTeam).not.toHaveBeenCalled()
  })

  it('AC-F2: durante el envío el botón queda deshabilitado', async () => {
    const user = userEvent.setup()
    let resolveCreate: (value: TeamDetail) => void = () => undefined
    vi.mocked(createTeam).mockImplementation(
      () =>
        new Promise<TeamDetail>((resolve) => {
          resolveCreate = resolve
        }),
    )
    vi.mocked(getTeam).mockResolvedValue(makeTeamDetail())
    renderTeamsNew()
    await screen.findByLabelText('Nombre del equipo')

    await user.type(screen.getByLabelText('Nombre del equipo'), 'Los Pumas')
    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

    const loadingButton = await screen.findByRole('button', { name: 'Creando…' })
    expect(loadingButton).toBeDisabled()

    resolveCreate(makeTeamDetail())
    // La navegación al detalle completa el flujo sin errores.
    expect(await screen.findByRole('heading', { name: 'Los Pumas' })).toBeInTheDocument()
  })

  it('401: limpia la sesión y el guard redirige al login (AC-F9)', async () => {
    const user = userEvent.setup()
    vi.mocked(createTeam).mockRejectedValue(new ApiError('Sesión inválida o expirada', 401))
    vi.mocked(logout).mockResolvedValue(undefined)
    renderTeamsNew()
    await screen.findByLabelText('Nombre del equipo')

    await user.type(screen.getByLabelText('Nombre del equipo'), 'Los Pumas')
    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('layout responsive del spec: card max-w-480px e inputs h-11', async () => {
    renderTeamsNew()
    await screen.findByLabelText('Nombre del equipo')

    expect(await screen.findByLabelText('Nombre del equipo')).toBeInTheDocument()
    expect(document.querySelector('.max-w-\\[480px\\]')).not.toBeNull()
    expect(screen.getByLabelText('Nombre del equipo').className).toContain('h-11')
    expect(screen.getByLabelText('Deporte').className).toContain('h-11')
  })

  it('AC-D4: precarga las comunas del usuario (GET /users/me) y las envía', async () => {
    const user = userEvent.setup()
    vi.mocked(getMe).mockResolvedValue({ ...me, comunas: [NUNOA, PROVIDENCIA] })
    vi.mocked(createTeam).mockResolvedValue(makeTeamDetail())
    vi.mocked(getTeam).mockResolvedValue(makeTeamDetail())
    renderTeamsNew()
    await findReadyCombobox('Comunas del equipo')

    // SCRUM-51: el AuthProvider ya trae /users/me al restaurar la sesión; la pantalla
    // reutiliza esas comunas del contexto y no repite la llamada.
    expect(getMe).toHaveBeenCalledTimes(1)
    expect(getMe).toHaveBeenCalledWith(makeAccessToken())
    expect(screen.getByRole('button', { name: 'Quitar Ñuñoa' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Quitar Providencia' })).toBeInTheDocument()
    expect(screen.getByText(/Si no eliges ninguna, usamos esas/)).toBeInTheDocument()

    await user.type(screen.getByLabelText('Nombre del equipo'), 'Los Pumas')
    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

    await waitFor(() =>
      expect(createTeam).toHaveBeenCalledWith(makeAccessToken(), {
        name: 'Los Pumas',
        sport: 'futbol',
        logoUrl: null,
        comunaIds: ['nunoa', 'providencia'],
      }),
    )
  })

  it('AC-D4: si se quitan todas, se omite comunaIds (el BE copia las del capitán)', async () => {
    const user = userEvent.setup()
    vi.mocked(getMe).mockResolvedValue({ ...me, comunas: [NUNOA] })
    vi.mocked(createTeam).mockResolvedValue(makeTeamDetail())
    vi.mocked(getTeam).mockResolvedValue(makeTeamDetail())
    renderTeamsNew()
    await findReadyCombobox('Comunas del equipo')

    await user.click(screen.getByRole('button', { name: 'Quitar Ñuñoa' }))
    await user.type(screen.getByLabelText('Nombre del equipo'), 'Los Pumas')
    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

    await waitFor(() => expect(createTeam).toHaveBeenCalled())
    expect(vi.mocked(createTeam).mock.calls[0][1]).not.toHaveProperty('comunaIds')
  })

  it('si GET /users/me falla, el formulario arranca sin comunas', async () => {
    vi.mocked(getMe).mockRejectedValue(new ApiError('Error interno', 500))
    renderTeamsNew()
    await findReadyCombobox('Comunas del equipo')
    expect(screen.queryByRole('list', { name: 'Comunas elegidas' })).not.toBeInTheDocument()
    expect(screen.getByText('0/5')).toBeInTheDocument()
    // review #6: sin comunas precargadas no se promete "usamos esas".
    expect(screen.queryByText(/usamos esas/)).not.toBeInTheDocument()
  })

  it('usa user.comunas del contexto sin llamar a GET /users/me', async () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/teams/new'] })
    render(
      <AuthContext.Provider
        value={{
          user: { ...me, comunas: [PROVIDENCIA] },
          accessToken: makeAccessToken(),
          status: 'ready',
          login: vi.fn(),
          register: vi.fn(),
          loginWithGoogle: vi.fn(),
          logout: vi.fn(),
          updateUser: vi.fn(),
        }}
      >
        <RouterProvider router={router} />
      </AuthContext.Provider>,
    )
    await findReadyCombobox('Comunas del equipo')
    expect(screen.getByRole('button', { name: 'Quitar Providencia' })).toBeInTheDocument()
    expect(getMe).not.toHaveBeenCalled()
  })
})
