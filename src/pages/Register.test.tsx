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
import { fillField } from '../test/fill-field'

/*
 * SCRUM-210: misma causa que NewVenue.test.tsx (ver su comentario y docs/CI.md). Estos tests llenan
 * el registro dentro del router completo: trabajo de CPU que en el runner self-hosted saturado pasó
 * de 5 s (hasta 6 tests en el peor job del 17-11). Además de pegar los datos de preparación
 * (`fillField`), el archivo usa el tope de 15 s de SCRUM-155: un test colgado sigue fallando.
 */
vi.setConfig({ testTimeout: 15_000 })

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

// SCRUM-210: datos de preparación pegados (un `input` por campo) en vez de tecleados letra a letra.
async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await fillField(user, screen.getByLabelText('Nombre'), 'Ana')
  await fillField(user, screen.getByLabelText('Email'), 'ana@example.com')
  await fillField(user, screen.getByLabelText('Contraseña'), 'password123')
  await fillField(user, screen.getByLabelText('Confirmar contraseña'), 'password123')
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
    expect(screen.getByText('Confirma tu contraseña')).toBeInTheDocument()
    expect(register).not.toHaveBeenCalled()
  })

  it('rechaza una confirmación diferente y enfoca el campo sin llamar a la API', async () => {
    const user = userEvent.setup()
    renderPage()
    await fillValidForm(user)
    await fillField(user, screen.getByLabelText('Confirmar contraseña'), 'different123')

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('Las contraseñas no coinciden')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Confirmar contraseña')).toHaveFocus())
    expect(register).not.toHaveBeenCalled()

    const confirmation = screen.getByLabelText('Confirmar contraseña')
    await user.clear(confirmation)
    await fillField(user, confirmation, 'password123')
    expect(screen.queryByText('Las contraseñas no coinciden')).not.toBeInTheDocument()
  })

  it('muestra y oculta cada contraseña de forma independiente sin enviar el formulario', async () => {
    const user = userEvent.setup()
    renderPage()
    const password = screen.getByLabelText('Contraseña')
    const confirmation = screen.getByLabelText('Confirmar contraseña')

    expect(password).toHaveAttribute('type', 'password')
    expect(confirmation).toHaveAttribute('type', 'password')
    await user.click(screen.getByRole('button', { name: 'Mostrar contraseña' }))
    expect(password).toHaveAttribute('type', 'text')
    expect(confirmation).toHaveAttribute('type', 'password')
    await user.click(screen.getByRole('button', { name: 'Mostrar contraseña de confirmación' }))
    expect(confirmation).toHaveAttribute('type', 'text')
    await user.click(screen.getByRole('button', { name: 'Ocultar contraseña' }))
    expect(password).toHaveAttribute('type', 'password')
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

    expect(await screen.findByRole('heading', { level: 1, name: /^Hola, Ana\./ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: /^Hola, Ana\./ })).toBeInTheDocument()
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
    await fillField(user, screen.getByLabelText('Nombre'), '  Ana  ')
    await fillField(user, screen.getByLabelText('Email'), '  ANA@Example.COM ')
    await fillField(user, screen.getByLabelText('Contraseña'), 'password123')
    await fillField(user, screen.getByLabelText('Confirmar contraseña'), 'password123')
    await pickComuna(user, 'Comunas donde juegas', 'nunoa', 'Ñuñoa')

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    await screen.findByRole('heading', { level: 1, name: /^Hola, Ana\./ })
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

  it('usa el layout Pizarra del spec: columna .pza-col en .pz-app.pzc e inputs pzl-input (FE-07, SCRUM-132)', async () => {
    renderPage()
    await act(async () => {
      await Promise.resolve()
    })
    const root = document.querySelector('main.pz-app.pzc')
    expect(root).not.toBeNull()
    const column = screen.getByRole('region', { name: 'Crear cuenta' })
    expect(column.className).toContain('pza-col')
    expect(root?.contains(column)).toBe(true)
    expect(screen.getByLabelText('Nombre').className).toContain('pzl-input')
    expect(screen.getByLabelText('Email').className).toContain('pzl-input')
    expect(screen.getByLabelText('Contraseña').className).toContain('pzl-input')
    expect(screen.getByRole('button', { name: 'Crear cuenta' }).className).toContain('pzc-cta')
    expect(document.querySelector('.max-w-sm')).toBeNull()
    // SCRUM-136: sin excepciones; ComunaPicker va en variante Pizarra (sin .pzl-paper ni clases Multicancha).
    expect(document.querySelector('.pzl-paper')).toBeNull()
    const legacy = /(^|[-:/ ])(tiza|losa|pasto|asfalto|superficie|cancha|cono-texto|shadow-pintada|rounded-cancha)(\b|$)/
    const offenders = Array.from(root?.querySelectorAll('*') ?? []).filter((el) => legacy.test(el.getAttribute('class') ?? ''))
    expect(offenders.map((el) => el.outerHTML.slice(0, 80))).toEqual([])
  })

  it('AC-D1: no se puede registrar sin comunas (error junto al campo y foco en el selector)', async () => {
    const user = userEvent.setup()
    renderPage()
    await findReadyCombobox('Comunas donde juegas')
    await fillField(user, screen.getByLabelText('Nombre'), 'Ana')
    await fillField(user, screen.getByLabelText('Email'), 'ana@example.com')
    await fillField(user, screen.getByLabelText('Contraseña'), 'password123')
    await fillField(user, screen.getByLabelText('Confirmar contraseña'), 'password123')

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

    await screen.findByRole('heading', { level: 1, name: /^Hola, Ana\./ })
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
    await fillField(user, screen.getByLabelText('Nombre'), 'Ana')
    await fillField(user, screen.getByLabelText('Email'), 'ana@example.com')
    await fillField(user, screen.getByLabelText('Contraseña'), 'password123')
    await fillField(user, screen.getByLabelText('Confirmar contraseña'), 'password123')
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('Elige entre 1 y 5 comunas')).toBeInTheDocument()
    await waitFor(() => expect(retry).toHaveFocus())
    expect(register).not.toHaveBeenCalled()
  })

  describe('Pizarra (SCRUM-132)', () => {
    it('SCRUM-136 AC4: el selector de comunas es la variante Pizarra, sin tarjeta .pzl-paper, con su hint asociado', async () => {
      renderPage()
      const combobox = await findReadyCombobox('Comunas donde juegas')
      expect(combobox.closest('.pzl-paper')).toBeNull()
      expect(combobox.closest('[data-variant="pizarra"]')).not.toBeNull()
      expect(combobox.closest('form')).not.toBeNull()
      expect(combobox).toHaveClass('pzl-input')
      expect(combobox).toHaveAccessibleDescription(/Elige hasta 5/)
    })

    it('errores por campo: pzl-error con aria-describedby y aria-invalid; el foco va al nombre', async () => {
      const user = userEvent.setup()
      renderPage()
      await findReadyCombobox('Comunas donde juegas')

      await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

      const nombreError = await screen.findByText('Ingresa tu nombre')
      expect(nombreError.className).toBe('pzl-error')
      const nombre = screen.getByLabelText('Nombre')
      expect(nombre).toHaveAttribute('aria-invalid', 'true')
      expect(nombre).toHaveAttribute('aria-describedby', nombreError.id)
      await waitFor(() => expect(nombre).toHaveFocus())
      // Con error, el hint de la contraseña deja su lugar al error.
      const password = screen.getByLabelText('Contraseña')
      expect(password).toHaveAttribute('aria-describedby', screen.getByText('Ingresa tu contraseña').id)
      expect(screen.queryByText('Mínimo 8 caracteres')).toBeNull()
    })

    it('el hint de la contraseña queda asociado por aria-describedby', () => {
      renderPage()
      const hint = screen.getByText('Mínimo 8 caracteres')
      expect(hint.className).toBe('pzc-muted')
      expect(screen.getByLabelText('Contraseña')).toHaveAttribute('aria-describedby', hint.id)
    })

    it('429: el error general va en .pzl-alert sobre el formulario', async () => {
      const user = userEvent.setup()
      vi.mocked(register).mockRejectedValue(new ApiError('Demasiados intentos. Espera un minuto.', 429))
      renderPage()
      await fillValidForm(user)

      await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

      const alert = await screen.findByText('Demasiados intentos. Espera un minuto.')
      const box = alert.closest('[role="alert"]')
      expect(box?.className).toBe('pzl-alert')
      expect(within(box as HTMLElement).queryByRole('button')).toBeNull()
    })

    it('500 sin errors[]: el mensaje va en la alerta general', async () => {
      const user = userEvent.setup()
      vi.mocked(register).mockRejectedValue(new ApiError('', 500))
      renderPage()
      await fillValidForm(user)

      await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

      const box = (await screen.findByText(/No pudimos crear tu cuenta|Intenta de nuevo/)).closest('[role="alert"]')
      expect(box?.className).toBe('pzl-alert')
    })

    it('el enlace "Inicio" vuelve a la landing', () => {
      renderPage()
      expect(screen.getByRole('link', { name: /Inicio/ })).toHaveAttribute('href', '/')
    })
  })
})
