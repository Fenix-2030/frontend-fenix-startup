import { render, screen, waitFor, within } from '@testing-library/react'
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
import { COMUNAS_FIXTURE, NUNOA, PROVIDENCIA, findReadyCombobox, pickComuna } from '../test/comunas-fixtures'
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

const COMUNAS_LABEL = '¿Dónde juegan?'

function formatGroup(): HTMLElement {
  return screen.getByRole('radiogroup', { name: '¿Qué juegan?' })
}

function formatRadio(code: 'F5' | 'F7' | 'F11'): HTMLElement {
  const perSide = { F5: 5, F7: 7, F11: 11 }[code]
  return within(formatGroup()).getByRole('radio', { name: `${code} ${perSide} por lado` })
}

describe('TeamsNew (Crear equipo)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(refresh).mockResolvedValue({ accessToken: makeAccessToken() })
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
    vi.mocked(getMe).mockResolvedValue(me)
  })

  it('valida en el cliente: nombre vacío no llama a la API y el foco va al nombre', async () => {
    const user = userEvent.setup()
    renderTeamsNew()
    await screen.findByLabelText('Nombre del equipo')

    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

    expect(await screen.findByText('Ingresa el nombre del equipo')).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre del equipo')).toHaveFocus()
    expect(createTeam).not.toHaveBeenCalled()
  })

  it('SCRUM-221 AC1: Pizarra según el artboard: cabecera, título y los cuatro campos, sin logo', async () => {
    renderTeamsNew()
    await findReadyCombobox(COMUNAS_LABEL)

    const main = screen.getByRole('main')
    expect(main).toHaveClass('pz-app', 'pzc')
    expect(main).toHaveAccessibleName('Arma tu equipo')
    expect(screen.getByRole('heading', { level: 1, name: 'Arma tu equipo' })).toBeInTheDocument()
    expect(screen.getByText('Nuevo equipo')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a Mis equipos' })).toHaveAttribute('href', '/teams')

    expect(screen.getByLabelText('Nombre del equipo')).toHaveClass('pzl-input')
    expect(screen.getByRole('radiogroup', { name: 'Deporte' })).toBeInTheDocument()
    expect(formatGroup()).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: COMUNAS_LABEL })).toBeInTheDocument()
    // El artboard no trae logo: el equipo se crea sin logo y se agrega desde "Editar equipo".
    expect(screen.queryByLabelText(/Logo/)).not.toBeInTheDocument()

    // Sin restos del sistema anterior (Multicancha) en la pantalla.
    const legacy = /(^|\s)(text-tiza|bg-superficie|rounded-cancha|shadow-pintada|text-asfalto|bg-cancha|bg-losa)(\s|$)/
    for (const el of [main, ...Array.from(main.querySelectorAll('[class]'))]) {
      expect(el.getAttribute('class') ?? '').not.toMatch(legacy)
    }
  })

  it('SCRUM-221 AC6: un solo botón azul en la vista, el de enviar, en la barra fija', async () => {
    renderTeamsNew()
    await screen.findByLabelText('Nombre del equipo')

    const blue = document.querySelectorAll('.pzc-cta')
    expect(blue).toHaveLength(1)
    expect(blue[0]).toBe(screen.getByRole('button', { name: 'Crear equipo' }))
    expect(blue[0]).toHaveAttribute('type', 'submit')
    expect(blue[0].closest('.pzc-dock')).not.toBeNull()
    expect(blue[0].closest('form')).not.toBeNull()
  })

  it('SCRUM-221 AC2: con fútbol, F7 viene preseleccionada y se envía `format` (cuerpo exacto)', async () => {
    const user = userEvent.setup()
    vi.mocked(createTeam).mockResolvedValue(makeTeamDetail())
    vi.mocked(getTeam).mockResolvedValue(makeTeamDetail())
    renderTeamsNew()
    await screen.findByLabelText('Nombre del equipo')

    expect(screen.getByRole('radio', { name: 'Fútbol' })).toBeChecked()
    expect(formatRadio('F7')).toBeChecked()
    expect(formatRadio('F5')).not.toBeChecked()
    expect(formatRadio('F11')).not.toBeChecked()
    expect(screen.getByText('Define cuántos cupos tiene tu pizarra. Puedes cambiarlo después.')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Nombre del equipo'), '  Los Pumas  ')
    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

    expect(await screen.findByRole('heading', { name: 'Los Pumas' })).toBeInTheDocument()
    expect(createTeam).toHaveBeenCalledTimes(1)
    expect(createTeam).toHaveBeenCalledWith(makeAccessToken(), {
      name: 'Los Pumas',
      sport: 'futbol',
      logoUrl: null,
      format: 'f7',
    })
    expect(getTeam).toHaveBeenCalledWith(makeAccessToken(), 'team-1', expect.anything())
  })

  it.each([
    ['F5', 'f5'],
    ['F11', 'f11'],
  ] as const)('SCRUM-221 AC2: elegir %s envía format "%s"', async (code, token) => {
    const user = userEvent.setup()
    vi.mocked(createTeam).mockResolvedValue(makeTeamDetail())
    vi.mocked(getTeam).mockResolvedValue(makeTeamDetail())
    renderTeamsNew()
    await screen.findByLabelText('Nombre del equipo')

    await user.click(formatRadio(code))
    expect(formatRadio(code)).toBeChecked()
    expect(formatRadio('F7')).not.toBeChecked()
    await user.type(screen.getByLabelText('Nombre del equipo'), 'Los Pumas')
    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

    await waitFor(() => expect(createTeam).toHaveBeenCalled())
    expect(vi.mocked(createTeam).mock.calls[0][1]).toEqual({
      name: 'Los Pumas',
      sport: 'futbol',
      logoUrl: null,
      format: token,
    })
  })

  it('SCRUM-221 AC6: el formato se elige con el teclado (Tab entra al grupo, las flechas mueven)', async () => {
    const user = userEvent.setup()
    renderTeamsNew()
    await screen.findByLabelText('Nombre del equipo')

    formatRadio('F7').focus()
    await user.keyboard('{ArrowRight}')
    expect(formatRadio('F11')).toBeChecked()
    expect(formatRadio('F11')).toHaveFocus()
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(formatRadio('F5')).toBeChecked()

    screen.getByRole('radio', { name: 'Fútbol' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: 'Básquetbol' })).toBeChecked()
  })

  it('SCRUM-221 AC2: las tarjetas solo aparecen con fútbol; con otro deporte no se envía `format`', async () => {
    const user = userEvent.setup()
    vi.mocked(createTeam).mockResolvedValue(makeTeamDetail())
    vi.mocked(getTeam).mockResolvedValue(makeTeamDetail())
    renderTeamsNew()
    await screen.findByLabelText('Nombre del equipo')

    await user.click(formatRadio('F5'))
    await user.click(screen.getByRole('radio', { name: 'Básquetbol' }))
    expect(screen.queryByRole('radiogroup', { name: '¿Qué juegan?' })).not.toBeInTheDocument()
    expect(screen.queryByText(/cupos tiene tu pizarra/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Otro' }))
    expect(screen.queryByRole('radiogroup', { name: '¿Qué juegan?' })).not.toBeInTheDocument()

    // De vuelta en fútbol reaparecen, con lo que se había elegido.
    await user.click(screen.getByRole('radio', { name: 'Fútbol' }))
    expect(formatRadio('F5')).toBeChecked()

    await user.click(screen.getByRole('radio', { name: 'Básquetbol' }))
    await user.type(screen.getByLabelText('Nombre del equipo'), 'Los Pumas')
    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

    expect(await screen.findByRole('heading', { name: 'Los Pumas' })).toBeInTheDocument()
    expect(vi.mocked(createTeam).mock.calls[0][1]).toEqual({
      name: 'Los Pumas',
      sport: 'basquetbol',
      logoUrl: null,
    })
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
    expect(screen.getByRole('heading', { name: 'Arma tu equipo' })).toBeInTheDocument()
    expect(getTeam).not.toHaveBeenCalled()
  })

  it('SCRUM-221: 400 en `format` muestra el error en el grupo "¿Qué juegan?" y le da el foco', async () => {
    const user = userEvent.setup()
    vi.mocked(createTeam).mockRejectedValue(
      new ApiError('Datos de equipo inválidos', 400, [{ field: 'format', message: 'El formato no es válido' }]),
    )
    renderTeamsNew()
    await screen.findByLabelText('Nombre del equipo')

    await user.type(screen.getByLabelText('Nombre del equipo'), 'Los Pumas')
    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

    expect(await screen.findByText('El formato no es válido')).toBeInTheDocument()
    await waitFor(() => expect(formatGroup()).toHaveFocus())
    expect(formatGroup()).toHaveAttribute('aria-invalid', 'true')
    expect(formatGroup()).toHaveAccessibleDescription(/El formato no es válido/)

    // Elegir otra tarjeta limpia el error.
    await user.click(formatRadio('F5'))
    expect(screen.queryByText('El formato no es válido')).not.toBeInTheDocument()
  })

  it('error sin campo (red o 500): aviso general, el formulario sigue en pantalla y se puede reintentar', async () => {
    const user = userEvent.setup()
    vi.mocked(createTeam)
      .mockRejectedValueOnce(new ApiError('No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.', 0, [], 'network'))
      .mockResolvedValueOnce(makeTeamDetail())
    vi.mocked(getTeam).mockResolvedValue(makeTeamDetail())
    renderTeamsNew()
    await screen.findByLabelText('Nombre del equipo')

    await user.type(screen.getByLabelText('Nombre del equipo'), 'Los Pumas')
    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No se pudo conectar con el servidor')
    expect(alert).toHaveClass('pzl-alert')
    expect(screen.getByLabelText('Nombre del equipo')).toHaveValue('Los Pumas')
    expect(formatRadio('F7')).toBeChecked()
    // El aviso no suma un segundo botón azul.
    expect(document.querySelectorAll('.pzc-cta')).toHaveLength(1)

    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('heading', { name: 'Los Pumas' })).toBeInTheDocument()
    expect(createTeam).toHaveBeenCalledTimes(2)
    expect(vi.mocked(createTeam).mock.calls[1][1]).toEqual(vi.mocked(createTeam).mock.calls[0][1])
  })

  it('error 500: aviso con el mensaje del servidor y "Reintentar"; un 4xx sin campo no ofrece reintento', async () => {
    const user = userEvent.setup()
    vi.mocked(createTeam)
      .mockRejectedValueOnce(new ApiError('Error interno', 500))
      .mockRejectedValueOnce(new ApiError('Llegaste al máximo de equipos', 409))
    renderTeamsNew()
    await screen.findByLabelText('Nombre del equipo')

    await user.type(screen.getByLabelText('Nombre del equipo'), 'Los Pumas')
    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Error interno')

    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Llegaste al máximo de equipos'))
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Crear equipo' })).toBeEnabled()
  })

  it('400 con un error que no es de ningún campo en pantalla: aviso general (no queda mudo)', async () => {
    const user = userEvent.setup()
    vi.mocked(createTeam).mockRejectedValue(
      new ApiError('Datos de equipo inválidos', 400, [{ field: 'logoUrl', message: 'Logo no permitido' }]),
    )
    renderTeamsNew()
    await screen.findByLabelText('Nombre del equipo')

    await user.type(screen.getByLabelText('Nombre del equipo'), 'Los Pumas')
    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Datos de equipo inválidos')
  })

  it('AC-F2: durante el envío el botón y los campos quedan deshabilitados', async () => {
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
    expect(formatRadio('F5')).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'Básquetbol' })).toBeDisabled()
    expect(screen.getByLabelText('Nombre del equipo')).toBeDisabled()

    resolveCreate(makeTeamDetail())
    // La navegación al detalle completa el flujo sin errores.
    expect(await screen.findByRole('heading', { name: 'Los Pumas' })).toBeInTheDocument()
    expect(createTeam).toHaveBeenCalledTimes(1)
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

  it('carga: mientras llegan las comunas del perfil se ve el estado de carga en Pizarra', async () => {
    vi.mocked(getMe).mockReturnValue(new Promise(() => undefined))
    const router = createMemoryRouter(routes, { initialEntries: ['/teams/new'] })
    render(
      <AuthContext.Provider
        value={{
          user: null,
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

    const status = await screen.findByRole('status', { name: 'Cargando formulario' })
    expect(status).toHaveClass('app-loading')
    expect(status).toHaveAttribute('aria-busy', 'true')
    expect(status.closest('.pz-app')).not.toBeNull()
    expect(screen.getByRole('heading', { name: 'Arma tu equipo' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Crear equipo' })).not.toBeInTheDocument()
  })

  it('sesión sin comunas en el contexto: las pide a GET /users/me, las precarga y actualiza el contexto', async () => {
    const updateUser = vi.fn()
    vi.mocked(getMe).mockResolvedValue({ ...me, comunas: [NUNOA] })
    const router = createMemoryRouter(routes, { initialEntries: ['/teams/new'] })
    render(
      <AuthContext.Provider
        value={{
          user: null,
          accessToken: makeAccessToken(),
          status: 'ready',
          login: vi.fn(),
          register: vi.fn(),
          loginWithGoogle: vi.fn(),
          logout: vi.fn(),
          updateUser,
        }}
      >
        <RouterProvider router={router} />
      </AuthContext.Provider>,
    )

    await findReadyCombobox(COMUNAS_LABEL)
    expect(screen.getByRole('button', { name: 'Quitar Ñuñoa' })).toBeInTheDocument()
    expect(getMe).toHaveBeenCalledWith(makeAccessToken(), expect.anything())
    expect(updateUser).toHaveBeenCalledWith({ ...me, comunas: [NUNOA] })
  })

  it('el aviso general se lleva a la vista (el botón vive en la barra fija)', async () => {
    const user = userEvent.setup()
    const scrollIntoView = vi.fn()
    HTMLElement.prototype.scrollIntoView = scrollIntoView
    try {
      vi.mocked(createTeam).mockRejectedValue(new ApiError('Error interno', 500))
      renderTeamsNew()
      await screen.findByLabelText('Nombre del equipo')

      await user.type(screen.getByLabelText('Nombre del equipo'), 'Los Pumas')
      await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

      const alert = await screen.findByRole('alert')
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' }))
      expect(scrollIntoView.mock.contexts[0]).toBe(alert)
    } finally {
      delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView
    }
  })

  it('AC-D4: precarga las comunas del usuario (GET /users/me) y las envía', async () => {
    const user = userEvent.setup()
    vi.mocked(getMe).mockResolvedValue({ ...me, comunas: [NUNOA, PROVIDENCIA] })
    vi.mocked(createTeam).mockResolvedValue(makeTeamDetail())
    vi.mocked(getTeam).mockResolvedValue(makeTeamDetail())
    renderTeamsNew()
    await findReadyCombobox(COMUNAS_LABEL)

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
        format: 'f7',
      }),
    )
  })

  it('AC-D4: si se quitan todas, se omite comunaIds (el BE copia las del capitán)', async () => {
    const user = userEvent.setup()
    vi.mocked(getMe).mockResolvedValue({ ...me, comunas: [NUNOA] })
    vi.mocked(createTeam).mockResolvedValue(makeTeamDetail())
    vi.mocked(getTeam).mockResolvedValue(makeTeamDetail())
    renderTeamsNew()
    await findReadyCombobox(COMUNAS_LABEL)

    await user.click(screen.getByRole('button', { name: 'Quitar Ñuñoa' }))
    await user.type(screen.getByLabelText('Nombre del equipo'), 'Los Pumas')
    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

    await waitFor(() => expect(createTeam).toHaveBeenCalled())
    expect(vi.mocked(createTeam).mock.calls[0][1]).not.toHaveProperty('comunaIds')
  })

  it('las comunas se eligen con el selector Pizarra y viajan en el POST', async () => {
    const user = userEvent.setup()
    vi.mocked(createTeam).mockResolvedValue(makeTeamDetail())
    vi.mocked(getTeam).mockResolvedValue(makeTeamDetail())
    renderTeamsNew()
    const combobox = await findReadyCombobox(COMUNAS_LABEL)
    expect(combobox.closest('[data-variant]')).toHaveAttribute('data-variant', 'pizarra')

    await pickComuna(user, COMUNAS_LABEL, 'macu', 'Macul')
    await user.type(screen.getByLabelText('Nombre del equipo'), 'Los Pumas')
    await user.click(screen.getByRole('button', { name: 'Crear equipo' }))

    await waitFor(() => expect(createTeam).toHaveBeenCalled())
    expect(vi.mocked(createTeam).mock.calls[0][1]).toEqual({
      name: 'Los Pumas',
      sport: 'futbol',
      logoUrl: null,
      comunaIds: ['macul'],
      format: 'f7',
    })
  })

  it('si GET /users/me falla, el formulario arranca sin comunas', async () => {
    vi.mocked(getMe).mockRejectedValue(new ApiError('Error interno', 500))
    renderTeamsNew()
    await findReadyCombobox(COMUNAS_LABEL)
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
    await findReadyCombobox(COMUNAS_LABEL)
    expect(screen.getByRole('button', { name: 'Quitar Providencia' })).toBeInTheDocument()
    expect(getMe).not.toHaveBeenCalled()
  })
})
