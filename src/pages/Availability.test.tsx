import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import { routes } from '../router'
import { ApiError, NETWORK_ERROR_MESSAGE } from '../services/api'
import { logout, refresh } from '../services/auth'
import { getMyAvailability, saveMyAvailability } from '../services/availability'
import type { MyAvailability } from '../services/availability'
import { getComunas } from '../services/comunas'
import { getMe } from '../services/users'
import type { Me } from '../services/users'
import { COMUNAS_FIXTURE, NUNOA } from '../test/comunas-fixtures'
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
vi.mock('../services/availability', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/availability')>()),
  getMyAvailability: vi.fn(),
  saveMyAvailability: vi.fn(),
  getTeamAvailability: vi.fn(),
}))

const TITLE = '¿Cuándo puedes jugar?'
const SAVE = 'Guardar disponibilidad'
const INVITE = /Todavía no marcas tu disponibilidad/

const me: Me = {
  id: 'usr-1',
  email: 'ana@example.com',
  nombre: 'Ana',
  createdAt: '2026-10-01T00:00:00.000Z',
  comunas: [NUNOA],
}

const never: MyAvailability = { slots: [], updatedAt: null }
const saved: MyAvailability = {
  slots: [
    { day: 2, slot: 'noche' },
    { day: 6, slot: 'manana' },
  ],
  updatedAt: '2026-11-18T22:30:00.000Z',
}

function renderAt(path = '/disponibilidad') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return router
}

function cell(name: string): HTMLElement {
  return screen.getByRole('button', { name })
}

async function findGrid(): Promise<HTMLElement> {
  return screen.findByRole('group', { name: TITLE })
}

describe('Availability (/disponibilidad) · SCRUM-225', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(refresh).mockResolvedValue({ accessToken: makeAccessToken() })
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
    vi.mocked(getMe).mockResolvedValue(me)
    vi.mocked(getMyAvailability).mockResolvedValue(saved)
  })

  describe('AC1 · ruta protegida con la grilla de 7 días × 3 franjas', () => {
    it('carga con GET /api/users/me/availability y pinta las 21 casillas', async () => {
      renderAt()
      const grid = await findGrid()

      expect(screen.getByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument()
      expect(getMyAvailability).toHaveBeenCalledTimes(1)
      expect(getMyAvailability).toHaveBeenCalledWith(makeAccessToken(), expect.anything())
      expect(within(grid).getAllByRole('button')).toHaveLength(21)
    })

    it('sin sesión redirige al login y no pide la disponibilidad', async () => {
      vi.mocked(refresh).mockRejectedValue(new Error('sin cookie'))
      renderAt()
      expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
      expect(getMyAvailability).not.toHaveBeenCalled()
    })

    it('mientras carga muestra el Spinner con su label y todavía no hay grilla ni botón de guardar', async () => {
      vi.mocked(getMyAvailability).mockImplementation(() => new Promise<MyAvailability>(() => {}))
      renderAt()
      expect(await screen.findByRole('status', { name: 'Cargando tu disponibilidad' })).toBeInTheDocument()
      expect(screen.queryByRole('group')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: SAVE })).not.toBeInTheDocument()
    })

    it('usa el scope Pizarra (.pz-app) y vuelve a Mi perfil', async () => {
      renderAt()
      await findGrid()
      expect(screen.getByRole('main')).toHaveClass('pz-app')
      expect(screen.getByRole('link', { name: 'Volver a Mi perfil' })).toHaveAttribute('href', '/profile')
    })
  })

  describe('AC2 · casillas como botones con aria-pressed y nombre accesible', () => {
    it('cada casilla es un <button type="button"> con nombre "Día, franja"', async () => {
      renderAt()
      const grid = await findGrid()
      const names = within(grid)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label'))

      expect(names.slice(0, 3)).toEqual(['Lunes, mañana', 'Lunes, tarde', 'Lunes, noche'])
      expect(names).toContain('Martes, noche')
      expect(names[20]).toBe('Domingo, noche')
      expect(new Set(names).size).toBe(21)
      for (const button of within(grid).getAllByRole('button')) {
        expect(button.tagName).toBe('BUTTON')
        expect(button).toHaveAttribute('type', 'button')
        expect(button).toHaveClass('pzdisp-cell')
      }
    })

    it('las guardadas llegan marcadas (aria-pressed="true") y con check; el resto no', async () => {
      renderAt()
      const grid = await findGrid()

      expect(cell('Martes, noche')).toHaveAttribute('aria-pressed', 'true')
      expect(cell('Sábado, mañana')).toHaveAttribute('aria-pressed', 'true')
      expect(cell('Martes, noche').querySelector('svg[aria-hidden="true"]')).not.toBeNull()
      expect(cell('Lunes, mañana')).toHaveAttribute('aria-pressed', 'false')
      expect(cell('Lunes, mañana').querySelector('svg')).toBeNull()
      expect(within(grid).getAllByRole('button', { pressed: true })).toHaveLength(2)
    })

    it('un clic marca y otro desmarca', async () => {
      const user = userEvent.setup()
      renderAt()
      await findGrid()

      await user.click(cell('Jueves, tarde'))
      expect(cell('Jueves, tarde')).toHaveAttribute('aria-pressed', 'true')
      expect(cell('Jueves, tarde').querySelector('svg')).not.toBeNull()

      await user.click(cell('Jueves, tarde'))
      expect(cell('Jueves, tarde')).toHaveAttribute('aria-pressed', 'false')
      expect(cell('Jueves, tarde').querySelector('svg')).toBeNull()
    })

    it('los rótulos visuales (Lun, Mañana…) no duplican nombres para el lector de pantalla', async () => {
      renderAt()
      const grid = await findGrid()
      for (const text of ['Lun', 'Dom', 'Mañana', 'Tarde', 'Noche']) {
        expect(within(grid).getByText(text)).toHaveAttribute('aria-hidden', 'true')
      }
    })
  })

  describe('AC2 · teclado', () => {
    it('Tab recorre las casillas en orden y espacio o Enter las cambian', async () => {
      const user = userEvent.setup()
      renderAt()
      await findGrid()

      cell('Lunes, mañana').focus()
      await user.keyboard(' ')
      expect(cell('Lunes, mañana')).toHaveAttribute('aria-pressed', 'true')

      await user.tab()
      expect(cell('Lunes, tarde')).toHaveFocus()
      await user.keyboard('{Enter}')
      expect(cell('Lunes, tarde')).toHaveAttribute('aria-pressed', 'true')

      await user.tab()
      await user.tab()
      expect(cell('Martes, mañana')).toHaveFocus()
    })

    it('ninguna casilla sale del orden de tabulación', async () => {
      renderAt()
      const grid = await findGrid()
      for (const button of within(grid).getAllByRole('button')) {
        expect(button).not.toHaveAttribute('tabindex')
        expect(button).toBeEnabled()
      }
    })

    it('las flechas mueven el foco por la grilla sin cambiar la selección', async () => {
      const user = userEvent.setup()
      renderAt()
      await findGrid()

      cell('Lunes, mañana').focus()
      await user.keyboard('{ArrowRight}')
      expect(cell('Lunes, tarde')).toHaveFocus()
      await user.keyboard('{ArrowDown}')
      expect(cell('Martes, tarde')).toHaveFocus()
      await user.keyboard('{ArrowLeft}')
      expect(cell('Martes, mañana')).toHaveFocus()
      await user.keyboard('{ArrowUp}')
      expect(cell('Lunes, mañana')).toHaveFocus()

      // En el borde el foco se queda donde está.
      await user.keyboard('{ArrowUp}{ArrowLeft}')
      expect(cell('Lunes, mañana')).toHaveFocus()
      expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(2)
    })
  })

  describe('AC3 · franjas y texto semanal', () => {
    it('muestra las franjas 8–13, 13–19 y 19–23 y las asocia a la grilla', async () => {
      renderAt()
      const grid = await findGrid()
      const legend = screen.getByText('Mañana 8–13 · Tarde 13–19 · Noche 19–23')
      expect(grid.getAttribute('aria-describedby')).toBe(legend.id)
      expect(screen.queryByText(/9–13/)).not.toBeInTheDocument()
    })

    it('no hay casilla "Repetir cada semana" ni ningún checkbox; el texto dice que es semanal', async () => {
      renderAt()
      await findGrid()
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
      expect(screen.queryByText(/Repetir cada semana/)).not.toBeInTheDocument()
      expect(screen.getByText(/Tu disponibilidad se repite todas las semanas/)).toBeInTheDocument()
    })
  })

  describe('AC4 · guardar con PUT, confirmación, error con reintento y privacidad', () => {
    it('muestra el aviso "Solo la ven tus equipos."', async () => {
      renderAt()
      await findGrid()
      expect(screen.getByText('Solo la ven tus equipos.')).toBeInTheDocument()
    })

    it('guarda con PUT el reemplazo total, ordenado, y lo confirma en un role="status"', async () => {
      const user = userEvent.setup()
      const next: MyAvailability = {
        slots: [
          { day: 1, slot: 'tarde' },
          { day: 6, slot: 'manana' },
        ],
        updatedAt: '2026-11-19T01:00:00.000Z',
      }
      vi.mocked(saveMyAvailability).mockResolvedValue(next)
      renderAt()
      await findGrid()
      expect(screen.getByRole('status')).toHaveTextContent('')

      await user.click(cell('Martes, noche')) // desmarca una guardada
      await user.click(cell('Lunes, tarde')) // marca una nueva
      await user.click(screen.getByRole('button', { name: SAVE }))

      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Guardamos tu disponibilidad.'))
      expect(saveMyAvailability).toHaveBeenCalledTimes(1)
      expect(saveMyAvailability).toHaveBeenCalledWith(makeAccessToken(), [
        { day: 1, slot: 'tarde' },
        { day: 6, slot: 'manana' },
      ])
      expect(cell('Lunes, tarde')).toHaveAttribute('aria-pressed', 'true')
      expect(cell('Martes, noche')).toHaveAttribute('aria-pressed', 'false')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('la grilla queda como respondió el servidor', async () => {
      const user = userEvent.setup()
      vi.mocked(saveMyAvailability).mockResolvedValue({
        slots: [{ day: 7, slot: 'tarde' }],
        updatedAt: '2026-11-19T01:00:00.000Z',
      })
      renderAt()
      await findGrid()

      await user.click(screen.getByRole('button', { name: SAVE }))

      await waitFor(() => expect(cell('Domingo, tarde')).toHaveAttribute('aria-pressed', 'true'))
      expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(1)
    })

    it('se puede guardar vacío ("no puedo ningún día") y la confirmación lo dice', async () => {
      const user = userEvent.setup()
      vi.mocked(saveMyAvailability).mockResolvedValue({ slots: [], updatedAt: '2026-11-19T01:00:00.000Z' })
      renderAt()
      await findGrid()

      await user.click(cell('Martes, noche'))
      await user.click(cell('Sábado, mañana'))
      expect(screen.getByText(/Sin casillas marcadas\. Si guardas así/)).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: SAVE }))

      await waitFor(() =>
        expect(screen.getByRole('status')).toHaveTextContent('Guardamos tu disponibilidad: sin días marcados.'),
      )
      expect(saveMyAvailability).toHaveBeenCalledWith(makeAccessToken(), [])
    })

    it('mientras guarda el botón dice "Guardando…", sigue enfocable y no envía dos veces', async () => {
      const user = userEvent.setup()
      let resolveSave: (value: MyAvailability) => void = () => {}
      vi.mocked(saveMyAvailability).mockImplementation(
        () =>
          new Promise<MyAvailability>((resolve) => {
            resolveSave = resolve
          }),
      )
      renderAt()
      await findGrid()

      await user.click(screen.getByRole('button', { name: SAVE }))
      const busy = await screen.findByRole('button', { name: 'Guardando…' })
      expect(busy).toHaveAttribute('aria-disabled', 'true')
      expect(busy).not.toBeDisabled()
      expect(busy).toHaveFocus()

      await user.click(busy)
      expect(saveMyAvailability).toHaveBeenCalledTimes(1)

      resolveSave(saved)
      const idle = await screen.findByRole('button', { name: SAVE })
      expect(idle).not.toHaveAttribute('aria-disabled')
      expect(idle).toHaveFocus()
    })

    it('un cambio hecho mientras se guardaba queda pendiente y no se pierde', async () => {
      const user = userEvent.setup()
      let resolveSave: (value: MyAvailability) => void = () => {}
      vi.mocked(saveMyAvailability).mockImplementation(
        () =>
          new Promise<MyAvailability>((resolve) => {
            resolveSave = resolve
          }),
      )
      renderAt()
      await findGrid()

      await user.click(screen.getByRole('button', { name: SAVE }))
      await screen.findByRole('button', { name: 'Guardando…' })
      await user.click(cell('Viernes, noche'))
      resolveSave(saved)

      await screen.findByRole('button', { name: SAVE })
      expect(cell('Viernes, noche')).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByText(/Tienes cambios sin guardar\./)).toBeInTheDocument()
    })

    it('error al guardar: alerta con el mensaje, las casillas siguen marcadas y "Reintentar" vuelve a enviar', async () => {
      const user = userEvent.setup()
      vi.mocked(saveMyAvailability)
        .mockRejectedValueOnce(new ApiError('Error interno del servidor', 500))
        .mockResolvedValueOnce({
          slots: [...saved.slots, { day: 5, slot: 'noche' }],
          updatedAt: '2026-11-19T01:00:00.000Z',
        })
      renderAt()
      await findGrid()

      await user.click(cell('Viernes, noche'))
      await user.click(screen.getByRole('button', { name: SAVE }))

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Error interno del servidor')
      expect(cell('Viernes, noche')).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('status')).toHaveTextContent('')
      expect(screen.getByText(/Tienes cambios sin guardar\./)).toBeInTheDocument()

      await user.click(within(alert).getByRole('button', { name: 'Reintentar' }))

      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Guardamos tu disponibilidad.'))
      expect(saveMyAvailability).toHaveBeenCalledTimes(2)
      expect(saveMyAvailability).toHaveBeenLastCalledWith(makeAccessToken(), [
        { day: 2, slot: 'noche' },
        { day: 5, slot: 'noche' },
        { day: 6, slot: 'manana' },
      ])
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      // "Reintentar" ya no existe: el foco quedó en el botón de guardar, no perdido en <body>.
      expect(screen.getByRole('button', { name: SAVE })).toHaveFocus()
    })

    it('404 al guardar (el endpoint aún no existe): mensaje propio, no el de la ruta', async () => {
      const user = userEvent.setup()
      vi.mocked(saveMyAvailability).mockRejectedValue(new ApiError('Ruta no encontrada', 404))
      renderAt()
      await findGrid()

      await user.click(screen.getByRole('button', { name: SAVE }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No pudimos guardar tu disponibilidad. Tus casillas siguen marcadas: intenta de nuevo.',
      )
      expect(screen.queryByText('Ruta no encontrada')).not.toBeInTheDocument()
    })

    it('fallo de red al guardar: mensaje fijo en español y se puede reintentar', async () => {
      const user = userEvent.setup()
      vi.mocked(saveMyAvailability).mockRejectedValue(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
      renderAt()
      await findGrid()

      await user.click(screen.getByRole('button', { name: SAVE }))

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent(NETWORK_ERROR_MESSAGE)
      expect(within(alert).getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
    })

    it('un error que no viene de la API no muestra texto crudo', async () => {
      const user = userEvent.setup()
      vi.mocked(saveMyAvailability).mockRejectedValue(new TypeError('Cannot read properties of undefined'))
      renderAt()
      await findGrid()

      await user.click(screen.getByRole('button', { name: SAVE }))

      expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos guardar tu disponibilidad.')
      expect(screen.queryByText(/Cannot read/)).not.toBeInTheDocument()
    })

    it('al cambiar una casilla después de guardar se borra la confirmación y avisa que hay cambios', async () => {
      const user = userEvent.setup()
      vi.mocked(saveMyAvailability).mockResolvedValue(saved)
      renderAt()
      await findGrid()
      expect(screen.queryByText(/Tienes cambios sin guardar\./)).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: SAVE }))
      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Guardamos tu disponibilidad.'))

      await user.click(cell('Miércoles, tarde'))
      expect(screen.getByRole('status')).toHaveTextContent('')
      expect(screen.getByText('Marcaste 3 casillas de 21. Tienes cambios sin guardar.')).toBeInTheDocument()

      await user.click(cell('Miércoles, tarde'))
      expect(screen.getByText('Marcaste 2 casillas de 21.')).toBeInTheDocument()
    })

    it('401 al guardar: limpia la sesión y lleva al login', async () => {
      const user = userEvent.setup()
      vi.mocked(saveMyAvailability).mockRejectedValue(new ApiError('Sesión inválida o expirada', 401))
      vi.mocked(logout).mockResolvedValue(undefined)
      renderAt()
      await findGrid()

      await user.click(screen.getByRole('button', { name: SAVE }))

      expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
      expect(logout).toHaveBeenCalledTimes(1)
    })
  })

  describe('nunca la guardó (updatedAt: null)', () => {
    it('invita a marcarla, sin alerta, con la grilla vacía y lista para guardar', async () => {
      vi.mocked(getMyAvailability).mockResolvedValue(never)
      renderAt()
      const grid = await findGrid()

      expect(screen.getByText(INVITE)).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(within(grid).queryAllByRole('button', { pressed: true })).toHaveLength(0)
      expect(screen.getByRole('button', { name: SAVE })).toBeEnabled()
    })

    it('con disponibilidad guardada no muestra la invitación', async () => {
      renderAt()
      await findGrid()
      expect(screen.queryByText(INVITE)).not.toBeInTheDocument()
    })

    it('guardada pero vacía (updatedAt con fecha) tampoco la muestra: ya respondió', async () => {
      vi.mocked(getMyAvailability).mockResolvedValue({ slots: [], updatedAt: '2026-11-18T22:30:00.000Z' })
      renderAt()
      await findGrid()
      expect(screen.queryByText(INVITE)).not.toBeInTheDocument()
      expect(screen.getByText(/Sin casillas marcadas/)).toBeInTheDocument()
    })

    it('al guardar por primera vez la invitación desaparece', async () => {
      const user = userEvent.setup()
      vi.mocked(getMyAvailability).mockResolvedValue(never)
      vi.mocked(saveMyAvailability).mockResolvedValue({
        slots: [{ day: 3, slot: 'noche' }],
        updatedAt: '2026-11-19T01:00:00.000Z',
      })
      renderAt()
      await findGrid()

      await user.click(cell('Miércoles, noche'))
      await user.click(screen.getByRole('button', { name: SAVE }))

      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Guardamos tu disponibilidad.'))
      expect(saveMyAvailability).toHaveBeenCalledWith(makeAccessToken(), [{ day: 3, slot: 'noche' }])
      expect(screen.queryByText(INVITE)).not.toBeInTheDocument()
    })
  })

  describe('error al cargar (el backend se construye en paralelo)', () => {
    it('404: alerta con mensaje propio y "Reintentar"; sin grilla ni botón de guardar', async () => {
      vi.mocked(getMyAvailability).mockRejectedValue(new ApiError('Ruta no encontrada', 404))
      renderAt()

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('No pudimos cargar tu disponibilidad. Intenta de nuevo en unos minutos.')
      expect(screen.queryByText('Ruta no encontrada')).not.toBeInTheDocument()
      expect(within(alert).getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
      // Sin lo guardado a la vista no se ofrece un PUT que lo reemplazaría entero.
      expect(screen.queryByRole('group')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: SAVE })).not.toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Volver a Mi perfil' })).toBeInTheDocument()
    })

    it('"Reintentar" vuelve a pedirla, la muestra y deja el foco en el título', async () => {
      const user = userEvent.setup()
      vi.mocked(getMyAvailability)
        .mockRejectedValueOnce(new ApiError('Error interno del servidor', 500))
        .mockResolvedValueOnce(saved)
      renderAt()

      expect(await screen.findByRole('alert')).toHaveTextContent('Error interno del servidor')
      await user.click(screen.getByRole('button', { name: 'Reintentar' }))

      await findGrid()
      expect(getMyAvailability).toHaveBeenCalledTimes(2)
      expect(cell('Martes, noche')).toHaveAttribute('aria-pressed', 'true')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1, name: TITLE })).toHaveFocus()
    })

    it('fallo de red: mensaje fijo en español', async () => {
      vi.mocked(getMyAvailability).mockRejectedValue(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
      renderAt()
      expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE)
    })

    it('401 al cargar: limpia la sesión y lleva al login', async () => {
      vi.mocked(getMyAvailability).mockRejectedValue(new ApiError('Sesión inválida o expirada', 401))
      vi.mocked(logout).mockResolvedValue(undefined)
      renderAt()
      expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
      expect(logout).toHaveBeenCalledTimes(1)
    })
  })

  describe('AC5 · acceso desde "Mi perfil"', () => {
    it('el enlace "Mi disponibilidad" del perfil abre la pantalla, y "Volver" regresa', async () => {
      const user = userEvent.setup()
      const router = renderAt('/profile')

      await user.click(await screen.findByRole('link', { name: /Mi disponibilidad/ }))
      await findGrid()
      expect(router.state.location.pathname).toBe('/disponibilidad')

      await user.click(screen.getByRole('link', { name: 'Volver a Mi perfil' }))
      expect(await screen.findByRole('heading', { name: 'Mi perfil' })).toBeInTheDocument()
    })
  })

  describe('AC6 · un solo botón azul por vista', () => {
    it('con la grilla lista, el único .pzc-cta es "Guardar disponibilidad"', async () => {
      renderAt()
      await findGrid()
      const blue = Array.from(document.querySelectorAll('.pzc-cta'))
      expect(blue).toHaveLength(1)
      expect(blue[0]).toHaveTextContent(SAVE)
    })

    it('con error al guardar sigue habiendo uno solo ("Reintentar" no es azul)', async () => {
      const user = userEvent.setup()
      vi.mocked(saveMyAvailability).mockRejectedValue(new ApiError('Error interno del servidor', 500))
      renderAt()
      await findGrid()
      await user.click(screen.getByRole('button', { name: SAVE }))
      await screen.findByRole('alert')

      expect(document.querySelectorAll('.pzc-cta')).toHaveLength(1)
      expect(screen.getByRole('button', { name: 'Reintentar' })).not.toHaveClass('pzc-cta')
    })

    it('cargando o con error de carga no hay ninguno', async () => {
      vi.mocked(getMyAvailability).mockRejectedValue(new ApiError('Error interno del servidor', 500))
      renderAt()
      await screen.findByRole('alert')
      expect(document.querySelectorAll('.pzc-cta')).toHaveLength(0)
    })
  })
})
