import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { logout, refresh } from '../services/auth'
import { getComunas } from '../services/comunas'
import { getMe, updateMyComunas } from '../services/users'
import type { Me } from '../services/users'
import { COMUNAS_FIXTURE, NUNOA, PROVIDENCIA, findReadyCombobox, pickComuna } from '../test/comunas-fixtures'
import { makeAccessToken } from '../test/teams-fixtures'

vi.mock('../services/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  loginWithGoogle: vi.fn(),
  refresh: vi.fn(),
  logout: vi.fn(),
}))
vi.mock('../services/users', () => ({ getMe: vi.fn(), updateMyComunas: vi.fn() }))
vi.mock('../services/comunas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/comunas')>()),
  getComunas: vi.fn(),
  getCachedComunas: vi.fn(() => null),
}))

const LABEL = 'Comunas donde juegas'

const me: Me = {
  id: 'usr-1',
  email: 'ana@example.com',
  nombre: 'Ana',
  createdAt: '2026-10-01T00:00:00.000Z',
  comunas: [NUNOA],
}

function renderAt(path = '/profile') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return router
}

describe('Profile (/profile)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(refresh).mockResolvedValue({ accessToken: makeAccessToken() })
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
    vi.mocked(getMe).mockResolvedValue(me)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('carga nombre, email y comunas (GET /users/me)', async () => {
    renderAt()
    expect(await screen.findByRole('heading', { name: 'Mi perfil' })).toBeInTheDocument()
    await findReadyCombobox(LABEL)

    expect(getMe).toHaveBeenCalledWith(makeAccessToken(), expect.anything())
    expect(screen.getByText('Ana')).toBeInTheDocument()
    expect(screen.getByText('ana@example.com')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Quitar Ñuñoa' })).toBeInTheDocument()
    expect(screen.queryByText('Agrega tus comunas para recibir sugerencias de rivales')).not.toBeInTheDocument()
  })

  it('"Guardar" queda deshabilitado mientras no haya cambios', async () => {
    const user = userEvent.setup()
    renderAt()
    await findReadyCombobox(LABEL)
    const save = screen.getByRole('button', { name: 'Guardar' })
    expect(save).toBeDisabled()

    await pickComuna(user, LABEL, 'provi', 'Providencia')
    expect(save).toBeEnabled()

    // Volver al estado guardado lo deshabilita de nuevo.
    await user.click(screen.getByRole('button', { name: 'Quitar Providencia' }))
    expect(save).toBeDisabled()
  })

  it('AC-D3: guarda con PUT, muestra éxito y persiste tras recargar', async () => {
    const user = userEvent.setup()
    const updated: Me = { ...me, comunas: [NUNOA, PROVIDENCIA] }
    vi.mocked(updateMyComunas).mockResolvedValue(updated)
    renderAt()
    await findReadyCombobox(LABEL)

    await pickComuna(user, LABEL, 'provi', 'Providencia')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Guardamos tus comunas')).toBeInTheDocument()
    expect(updateMyComunas).toHaveBeenCalledWith(makeAccessToken(), ['nunoa', 'providencia'])
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()

    // "Recarga": nuevo montaje, el BE devuelve las comunas guardadas.
    vi.mocked(getMe).mockResolvedValue(updated)
    cleanup()
    renderAt()
    await findReadyCombobox(LABEL)
    expect(screen.getByRole('button', { name: 'Quitar Providencia' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Quitar Ñuñoa' })).toBeInTheDocument()
  })

  it('error al guardar: banner con el mensaje y el botón vuelve a habilitarse', async () => {
    const user = userEvent.setup()
    vi.mocked(updateMyComunas).mockRejectedValue(new ApiError('Error interno del servidor', 500))
    renderAt()
    await findReadyCombobox(LABEL)

    await pickComuna(user, LABEL, 'provi', 'Providencia')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Error interno del servidor')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled()
    expect(screen.queryByText('Guardamos tus comunas')).not.toBeInTheDocument()
  })

  it('AC-D5: un 400 con errors[comunaIds] se muestra junto al selector y lo enfoca', async () => {
    const user = userEvent.setup()
    vi.mocked(updateMyComunas).mockRejectedValue(
      new ApiError('Datos inválidos', 400, [{ field: 'comunaIds', message: 'Comuna inválida: providencia' }]),
    )
    renderAt()
    await findReadyCombobox(LABEL)

    await pickComuna(user, LABEL, 'provi', 'Providencia')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Comuna inválida: providencia')).toBeInTheDocument()
    const combobox = screen.getByRole('combobox', { name: LABEL })
    expect(combobox).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(combobox).toHaveFocus())
  })

  it('no deja guardar sin comunas (1..5) y no llama a la API', async () => {
    const user = userEvent.setup()
    renderAt()
    await findReadyCombobox(LABEL)

    await user.click(screen.getByRole('button', { name: 'Quitar Ñuñoa' }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByText('Elige entre 1 y 5 comunas')).toBeInTheDocument()
    expect(updateMyComunas).not.toHaveBeenCalled()
  })

  it('usuario sin comunas: muestra el aviso para agregarlas', async () => {
    vi.mocked(getMe).mockResolvedValue({ ...me, comunas: [] })
    renderAt()
    expect(
      await screen.findByText('Agrega tus comunas para recibir sugerencias de rivales'),
    ).toBeInTheDocument()
  })

  it('error al cargar: muestra el mensaje y Reintentar vuelve a pedir el perfil', async () => {
    const user = userEvent.setup()
    // 1ª llamada: la del AuthProvider al restaurar la sesión (SCRUM-51); 2ª: la de la pantalla.
    vi.mocked(getMe).mockResolvedValueOnce(me).mockRejectedValueOnce(new ApiError('Error interno del servidor', 500))
    renderAt()

    expect(await screen.findByText('Error interno del servidor')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    await findReadyCombobox(LABEL)
    expect(getMe).toHaveBeenCalledTimes(3)
  })

  it('401 al cargar: limpia la sesión y redirige al login', async () => {
    vi.mocked(getMe).mockRejectedValue(new ApiError('Sesión inválida o expirada', 401))
    vi.mocked(logout).mockResolvedValue(undefined)
    renderAt()
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('401 al guardar: limpia la sesión', async () => {
    const user = userEvent.setup()
    vi.mocked(updateMyComunas).mockRejectedValue(new ApiError('Sesión inválida o expirada', 401))
    vi.mocked(logout).mockResolvedValue(undefined)
    renderAt()
    await findReadyCombobox(LABEL)
    await pickComuna(user, LABEL, 'provi', 'Providencia')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
  })

  it('sin sesión redirige al login (ruta protegida)', async () => {
    vi.mocked(refresh).mockRejectedValue(new Error('sin cookie'))
    renderAt()
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(getMe).not.toHaveBeenCalled()
  })

  it('Home con sesión muestra el link "Mi perfil" que lleva a /profile', async () => {
    const user = userEvent.setup()
    renderAt('/')
    await user.click(await screen.findByRole('link', { name: 'Mi perfil' }))
    expect(await screen.findByRole('heading', { name: 'Mi perfil' })).toBeInTheDocument()
  })

  it('SCRUM-134 AC1: usa el scope Pizarra y no deja clases del sistema anterior fuera de .pzl-paper', async () => {
    vi.stubEnv('VITE_GTM_ID', 'GTM-ABC1234') // hace visible "Preferencias de cookies"
    renderAt()
    await findReadyCombobox(LABEL)
    const main = screen.getByRole('main')
    expect(main).toHaveClass('pz-app')
    expect(screen.getByRole('button', { name: 'Preferencias de cookies' })).toBeInTheDocument()

    const legacy = /(^|[-:/ ])(tiza|losa|pasto|asfalto)(\b|$)/
    const own = [main, ...Array.from(main.querySelectorAll('*'))].filter((el) => !el.closest('.pzl-paper'))
    const offenders = own.filter((el) => legacy.test(el.getAttribute('class') ?? '')).map((el) => el.outerHTML.slice(0, 80))
    expect(offenders).toEqual([])
    // Sin `Page`/`CourtHeader`/`Card` del sistema anterior (que traen fondo y sombra pintada).
    const painted = Array.from(main.querySelectorAll('[class*="shadow-pintada"], [class*="rounded-cancha"]'))
    expect(painted.filter((el) => !el.closest('.pzl-paper'))).toEqual([])
  })

  it('SCRUM-134 AC2: sin comunas el aviso es visible y no es una alerta', async () => {
    vi.mocked(getMe).mockResolvedValue({ ...me, comunas: [] })
    renderAt()
    const notice = await screen.findByText('Agrega tus comunas para recibir sugerencias de rivales')
    expect(notice).not.toHaveAttribute('role', 'alert')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('SCRUM-134 AC3: el éxito se anuncia en un role=status y "Guardar" se deshabilita', async () => {
    const user = userEvent.setup()
    vi.mocked(updateMyComunas).mockResolvedValue({ ...me, comunas: [NUNOA, PROVIDENCIA] })
    renderAt()
    await findReadyCombobox(LABEL)
    expect(screen.getByRole('status')).toHaveTextContent('')

    await pickComuna(user, LABEL, 'provi', 'Providencia')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Guardamos tus comunas'))
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
  })

  it('SCRUM-134 AC4: error de cantidad asociado al selector por aria-describedby y con foco', async () => {
    const user = userEvent.setup()
    renderAt()
    await findReadyCombobox(LABEL)
    await user.click(screen.getByRole('button', { name: 'Quitar Ñuñoa' }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    const error = screen.getByText('Elige entre 1 y 5 comunas')
    const combobox = screen.getByRole('combobox', { name: LABEL })
    expect(combobox.getAttribute('aria-describedby')).toContain(error.id)
    await waitFor(() => expect(combobox).toHaveFocus())
    expect(updateMyComunas).not.toHaveBeenCalled()
  })

  it('SCRUM-134 AC5: el error de guardado se anuncia como alerta con el mensaje', async () => {
    const user = userEvent.setup()
    vi.mocked(updateMyComunas).mockRejectedValue(new ApiError('Error interno del servidor', 500))
    renderAt()
    await findReadyCombobox(LABEL)
    await pickComuna(user, LABEL, 'provi', 'Providencia')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno del servidor')
  })

  it('SCRUM-134 AC5: mientras carga muestra el Spinner con su label', async () => {
    vi.mocked(getMe).mockResolvedValueOnce(me).mockImplementationOnce(() => new Promise<Me>(() => {}))
    renderAt()
    expect(await screen.findByRole('status', { name: 'Cargando tu perfil' })).toBeInTheDocument()
  })

  it('SCRUM-225 AC5: enlace "Mi disponibilidad" a /disponibilidad, con el aviso de privacidad', async () => {
    renderAt()
    await findReadyCombobox(LABEL)
    const link = screen.getByRole('link', { name: /Mi disponibilidad/ })
    expect(link).toHaveAttribute('href', '/disponibilidad')
    expect(link).toHaveTextContent('Solo la ven tus equipos.')
  })

  it('SCRUM-225 AC6: el enlace no es azul; el único .pzc-cta del perfil sigue siendo "Guardar"', async () => {
    renderAt()
    await findReadyCombobox(LABEL)
    expect(screen.getByRole('link', { name: /Mi disponibilidad/ })).not.toHaveClass('pzc-cta')
    const blue = Array.from(document.querySelectorAll('.pzc-cta'))
    expect(blue).toHaveLength(1)
    expect(blue[0]).toHaveTextContent('Guardar')
  })

  it('SCRUM-225: el acceso sigue disponible aunque el perfil no cargue', async () => {
    vi.mocked(getMe).mockResolvedValueOnce(me).mockRejectedValueOnce(new ApiError('Error interno del servidor', 500))
    renderAt()
    expect(await screen.findByText('Error interno del servidor')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Mi disponibilidad/ })).toHaveAttribute('href', '/disponibilidad')
  })

  it('SCRUM-225: mientras el perfil carga el acceso no se pinta (no salta al llegar los datos)', async () => {
    vi.mocked(getMe).mockResolvedValueOnce(me).mockImplementationOnce(() => new Promise<Me>(() => {}))
    renderAt()
    await screen.findByRole('status', { name: 'Cargando tu perfil' })
    expect(screen.queryByRole('link', { name: /Mi disponibilidad/ })).not.toBeInTheDocument()
  })
})
