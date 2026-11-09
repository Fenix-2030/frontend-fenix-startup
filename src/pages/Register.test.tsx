import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { register } from '../services/auth'
import type { AuthData } from '../services/auth'
import { getComunas } from '../services/comunas'
import { COMUNAS_FIXTURE, findReadyCombobox, pickComuna } from '../test/comunas-fixtures'

vi.mock('../services/comunas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/comunas')>()),
  getComunas: vi.fn(),
  getCachedComunas: vi.fn(() => null),
}))

vi.mock('../services/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  loginWithGoogle: vi.fn(),
  // Sin cookie: el refresh del boot rechaza y la app queda anónima.
  refresh: vi.fn().mockRejectedValue(new Error('sin cookie')),
  logout: vi.fn(),
}))

const anaUser = {
  id: 'usr-1',
  email: 'ana@example.com',
  nombre: 'Ana',
  createdAt: '2026-10-20T00:00:00.000Z',
}

function renderPage() {
  const router = createMemoryRouter(routes, { initialEntries: ['/registro'] })
  return render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Nombre'), 'Ana')
  await user.type(screen.getByLabelText('Email'), 'ana@example.com')
  await user.type(screen.getByLabelText('Contraseña'), 'password123')
  await pickComuna(user, 'Comunas donde juegas', 'nunoa', 'Ñuñoa')
}

describe('Register', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
  })

  it('valida los tres campos en el cliente sin llamar a la API', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('Ingresa tu nombre')).toBeInTheDocument()
    expect(screen.getByText('Ingresa tu email')).toBeInTheDocument()
    expect(screen.getByText('Ingresa tu contraseña')).toBeInTheDocument()
    expect(register).not.toHaveBeenCalled()
  })

  it('valida nombre corto, email inválido y contraseña corta', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.type(screen.getByLabelText('Nombre'), 'A')
    await user.type(screen.getByLabelText('Email'), 'sin-arroba')
    await user.type(screen.getByLabelText('Contraseña'), '123')

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('El nombre debe tener entre 2 y 100 caracteres')).toBeInTheDocument()
    expect(screen.getByText('El email es inválido')).toBeInTheDocument()
    expect(screen.getByText('La contraseña debe tener entre 8 y 72 caracteres')).toBeInTheDocument()
    expect(register).not.toHaveBeenCalled()
  })

  it('muestra el hint de la contraseña cuando no hay error', async () => {
    renderPage()
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getByText('Mínimo 8 caracteres')).toBeInTheDocument()
  })

  it('muestra estado de carga y al 201 navega a la Home con la sesión activa (FE-01)', async () => {
    const user = userEvent.setup()
    let resolveRegister: (value: AuthData) => void = () => undefined
    vi.mocked(register).mockImplementation(
      () =>
        new Promise<AuthData>((resolve) => {
          resolveRegister = resolve
        }),
    )
    renderPage()
    await fillValidForm(user)

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    const loadingButton = await screen.findByRole('button', { name: 'Creando cuenta…' })
    expect(loadingButton).toBeDisabled()

    await act(async () => {
      resolveRegister({ user: anaUser, accessToken: 'at-1' })
    })

    expect(await screen.findByText('Hola, Ana')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Hola, Ana' })).toBeInTheDocument()
  })

  it('409 muestra "El email ya está registrado" en el campo email y permanece en /registro (FE-02)', async () => {
    const user = userEvent.setup()
    vi.mocked(register).mockRejectedValue(new ApiError('El email ya está registrado', 409))
    renderPage()
    await fillValidForm(user)

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('El email ya está registrado')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Crear cuenta' })).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
  })

  it('400 con errors[] muestra cada mensaje bajo su campo (FE-04)', async () => {
    const user = userEvent.setup()
    vi.mocked(register).mockRejectedValue(
      new ApiError('Datos de registro inválidos', 400, [
        { field: 'nombre', message: 'El nombre debe tener entre 2 y 100 caracteres' },
        { field: 'email', message: 'El email es inválido' },
      ]),
    )
    renderPage()
    await fillValidForm(user)

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('El nombre debe tener entre 2 y 100 caracteres')).toBeInTheDocument()
    expect(screen.getByText('El email es inválido')).toBeInTheDocument()
  })

  it('normaliza email y nombre antes de llamar a la API', async () => {
    const user = userEvent.setup()
    vi.mocked(register).mockResolvedValue({ user: anaUser, accessToken: 'at-1' })
    renderPage()
    await user.type(screen.getByLabelText('Nombre'), '  Ana  ')
    await user.type(screen.getByLabelText('Email'), '  ANA@Example.COM ')
    await user.type(screen.getByLabelText('Contraseña'), 'password123')
    await pickComuna(user, 'Comunas donde juegas', 'nunoa', 'Ñuñoa')

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    await screen.findByText('Hola, Ana')
    expect(register).toHaveBeenCalledWith({
      email: 'ana@example.com',
      password: 'password123',
      nombre: 'Ana',
      comunaIds: ['nunoa'],
    })
  })

  it('el link "Inicia sesión" lleva a /login', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('link', { name: 'Inicia sesión' }))

    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
  })

  it('usa el layout responsive del spec: card max-w-sm/sm:max-w-md e inputs h-11 (FE-07)', async () => {
    renderPage()
    await act(async () => {
      await Promise.resolve()
    })
    const card = document.querySelector('.max-w-sm')
    expect(card).not.toBeNull()
    expect(card?.className).toContain('sm:max-w-md')
    expect(screen.getByLabelText('Nombre').className).toContain('h-11')
    expect(screen.getByLabelText('Email').className).toContain('h-11')
    expect(screen.getByLabelText('Contraseña').className).toContain('h-11')
  })

  it('AC-D1: no se puede registrar sin comunas (error junto al campo y foco en el selector)', async () => {
    const user = userEvent.setup()
    renderPage()
    await findReadyCombobox('Comunas donde juegas')
    await user.type(screen.getByLabelText('Nombre'), 'Ana')
    await user.type(screen.getByLabelText('Email'), 'ana@example.com')
    await user.type(screen.getByLabelText('Contraseña'), 'password123')

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('Elige entre 1 y 5 comunas')).toBeInTheDocument()
    const combobox = screen.getByRole('combobox', { name: 'Comunas donde juegas' })
    expect(combobox).toHaveAttribute('aria-invalid', 'true')
    expect(combobox).toHaveFocus()
    expect(register).not.toHaveBeenCalled()

    // Elegir una comuna limpia el error.
    await pickComuna(user, 'Comunas donde juegas', 'provi', 'Providencia')
    expect(screen.queryByText('Elige entre 1 y 5 comunas')).not.toBeInTheDocument()
  })

  it('AC-D1: con varias comunas envía comunaIds en el orden elegido', async () => {
    const user = userEvent.setup()
    vi.mocked(register).mockResolvedValue({ user: { ...anaUser, comunas: [] }, accessToken: 'at-1' })
    renderPage()
    await fillValidForm(user)
    await pickComuna(user, 'Comunas donde juegas', 'maipu', 'Maipú')
    expect(within(screen.getByRole('list', { name: 'Comunas elegidas' })).getAllByRole('listitem')).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    await screen.findByText('Hola, Ana')
    expect(register).toHaveBeenCalledWith(expect.objectContaining({ comunaIds: ['nunoa', 'maipu'] }))
  })

  it('AC-D5: un 400 con errors[comunaIds] se muestra junto al selector', async () => {
    const user = userEvent.setup()
    vi.mocked(register).mockRejectedValue(
      new ApiError('Datos de registro inválidos', 400, [{ field: 'comunaIds', message: 'Comuna inválida: nunoa' }]),
    )
    renderPage()
    await fillValidForm(user)

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('Comuna inválida: nunoa')).toBeInTheDocument()
    const combobox = screen.getByRole('combobox', { name: 'Comunas donde juegas' })
    expect(combobox).toHaveAttribute('aria-invalid', 'true')
    expect(combobox).toHaveAccessibleDescription(expect.stringContaining('Comuna inválida: nunoa'))
  })

  it('review #1: Enter en el selector con una búsqueda sin coincidencias no envía el registro', async () => {
    const user = userEvent.setup()
    renderPage()
    await fillValidForm(user)
    await user.type(screen.getByRole('combobox', { name: 'Comunas donde juegas' }), 'zzz{Enter}')
    expect(register).not.toHaveBeenCalled()
  })

  it('review #2: tras un 409 el foco va al email (ya rehabilitado)', async () => {
    const user = userEvent.setup()
    vi.mocked(register).mockRejectedValue(new ApiError('El email ya está registrado', 409))
    renderPage()
    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    await screen.findByText('El email ya está registrado')
    await waitFor(() => expect(screen.getByLabelText('Email')).toHaveFocus())
  })

  it('review #2: tras un 400 con errors[comunaIds] el foco va al selector', async () => {
    const user = userEvent.setup()
    vi.mocked(register).mockRejectedValue(
      new ApiError('Datos inválidos', 400, [{ field: 'comunaIds', message: 'Comuna inválida: nunoa' }]),
    )
    renderPage()
    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    await screen.findByText('Comuna inválida: nunoa')
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Comunas donde juegas' })).toHaveFocus())
  })

  it('review #5: con el catálogo caído, enviar sin comunas enfoca "Reintentar"', async () => {
    const user = userEvent.setup()
    vi.mocked(getComunas).mockRejectedValue(new Error('red'))
    renderPage()
    const retry = await screen.findByRole('button', { name: 'Reintentar' })
    await user.type(screen.getByLabelText('Nombre'), 'Ana')
    await user.type(screen.getByLabelText('Email'), 'ana@example.com')
    await user.type(screen.getByLabelText('Contraseña'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('Elige entre 1 y 5 comunas')).toBeInTheDocument()
    await waitFor(() => expect(retry).toHaveFocus())
    expect(register).not.toHaveBeenCalled()
  })
})
