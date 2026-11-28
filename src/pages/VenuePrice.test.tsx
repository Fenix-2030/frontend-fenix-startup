import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import type { AuthContextValue } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { PRICE_INVALID_ERROR, PRICE_RANGE_ERROR } from '../features/canchas/precio'
import { getSelectorMemory, rememberSelector, resetSelectorMemory } from '../features/canchas/selectorMemory'
import { routes } from '../router'
import { ApiError, NETWORK_ERROR_MESSAGE } from '../services/api'
import { listTeams } from '../services/teams'
import { getVenue, updateVenue } from '../services/venues'
import type { VenueDetail } from '../services/venues'
import { makeAccessToken } from '../test/teams-fixtures'
import {
  PRICE_FORMAT_HINT,
  PRICE_NOTE_OFFENSIVE,
  PRICE_REMOVE_NOTICE,
  PRICE_REMOVED_TEXT,
  PRICE_SAVED_TEXT,
  PRICE_SAVE_ERROR,
  PRICE_UNCHANGED_TEXT,
} from './VenuePrice'

vi.mock('../services/teams', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/teams')>()),
  listTeams: vi.fn(),
}))

vi.mock('../services/venues', () => ({
  createVenue: vi.fn(),
  listVenues: vi.fn(),
  getVenue: vi.fn(),
  updateVenue: vi.fn(),
  archiveVenue: vi.fn(),
}))

const venue: VenueDetail = {
  id: 'v-1',
  name: 'Complejo Dávila',
  sports: ['futbol'],
  city: 'Santiago',
  address: 'Av. Dávila 1234',
  photos: [],
  lat: null,
  lng: null,
  archived: false,
  createdAt: '2026-10-20T00:00:00.000Z',
  updatedAt: '2026-10-20T00:00:00.000Z',
  owner: { id: 'usr-1', nombre: 'Ana' },
  comuna: { id: 'pac', nombre: 'Pedro Aguirre Cerda' },
}

const withPrice: VenueDetail = { ...venue, price: { perHour: 25000, format: 'f7', note: 'Incluye petos y balón' } }

function renderPrice(auth: { userId: string | null; accessToken?: string } = { userId: 'usr-1' }) {
  const router = createMemoryRouter(routes, { initialEntries: ['/venues/v-1/precio'] })
  const logout = vi.fn()
  const value: AuthContextValue = {
    user:
      auth.userId === null
        ? null
        : { id: auth.userId, email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' },
    accessToken: auth.accessToken ?? 'at-1',
    status: 'ready',
    login: vi.fn(),
    register: vi.fn(),
    loginWithGoogle: vi.fn(),
    logout,
    updateUser: vi.fn(),
  }
  render(
    <ToastProvider>
      <AuthContext.Provider value={value}>
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </ToastProvider>,
  )
  return { router, logout, user: userEvent.setup() }
}

const priceInput = () => screen.getByLabelText('Precio por hora (CLP)')
const noteInput = () => screen.getByLabelText('Detalle (opcional)')
const formatGroup = () => screen.getByRole('group', { name: '¿Para qué formato? (opcional)' })
const formatButton = (name: string) => within(formatGroup()).getByRole('button', { name })
const saveButton = () => screen.getByRole('button', { name: 'Guardar precio' })
const preview = () => screen.queryByRole('region', { name: 'Así lo verá el capitán' })

/** El detalle de la cancha (destino tras guardar o al no ser el dueño). */
async function expectDetail(router: ReturnType<typeof createMemoryRouter>): Promise<void> {
  await waitFor(() => expect(router.state.location.pathname).toBe('/venues/v-1'))
  expect(await screen.findByRole('heading', { level: 1, name: 'Complejo Dávila' })).toBeInTheDocument()
}

beforeEach(() => {
  vi.clearAllMocks()
  resetSelectorMemory()
  vi.mocked(listTeams).mockResolvedValue([])
  vi.mocked(getVenue).mockResolvedValue(venue)
})

describe('VenuePrice · "¿Cuánto cuesta jugar aquí?" (SCRUM-223)', () => {
  describe('AC1 · ruta y acceso', () => {
    it('el dueño ve la pantalla en /venues/:venueId/precio, en Pizarra y con la cancha en la cabecera', async () => {
      renderPrice()

      expect(await screen.findByLabelText('Precio por hora (CLP)')).toBeInTheDocument()
      const main = screen.getByRole('main')
      expect(main).toHaveClass('pz-app', 'pzc')
      expect(main).toHaveAccessibleName('¿Cuánto cuesta jugar aquí?')
      expect(screen.getByRole('heading', { level: 1, name: '¿Cuánto cuesta jugar aquí?' })).toBeInTheDocument()
      expect(screen.getByText('Editar cancha')).toBeInTheDocument()
      expect(screen.getByText('Complejo Dávila · Pedro Aguirre Cerda')).toBeInTheDocument()
      expect(screen.getByText('Con el precio, los capitanes ven cuánto pone cada jugador antes de desafiar.')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Volver a la cancha' })).toHaveAttribute('href', '/venues/v-1')
      expect(getVenue).toHaveBeenCalledWith('v-1', 'at-1', expect.anything())
    })

    it('quien no es el dueño vuelve al detalle de la cancha, sin ver el formulario', async () => {
      const { router } = renderPrice({ userId: 'usr-2' })

      await expectDetail(router)
      expect(screen.queryByLabelText('Precio por hora (CLP)')).not.toBeInTheDocument()
      expect(updateVenue).not.toHaveBeenCalled()
    })

    it('sesión restaurada por refresh (user null): el dueño se reconoce por el sub del JWT', async () => {
      renderPrice({ userId: null, accessToken: makeAccessToken('usr-1') })
      expect(await screen.findByLabelText('Precio por hora (CLP)')).toBeInTheDocument()
    })

    it('sesión restaurada por refresh de otra persona: vuelve al detalle', async () => {
      const { router } = renderPrice({ userId: null, accessToken: makeAccessToken('usr-9') })
      await expectDetail(router)
    })

    it('token sin sub legible: no se puede saber quién es y vuelve al detalle', async () => {
      const { router } = renderPrice({ userId: null, accessToken: 'no-es-un-jwt' })
      await expectDetail(router)
    })

    it('una cancha archivada no se edita: vuelve al detalle', async () => {
      vi.mocked(getVenue).mockResolvedValue({ ...venue, archived: true })
      const { router } = renderPrice()

      await waitFor(() => expect(router.state.location.pathname).toBe('/venues/v-1'))
      expect(await screen.findByText('Archivada')).toBeInTheDocument()
    })
  })

  describe('AC6 · carga y error', () => {
    it('carga: estado de carga en Pizarra, con el título ya en pantalla y sin formulario', async () => {
      vi.mocked(getVenue).mockReturnValue(new Promise(() => undefined))
      renderPrice()

      const status = await screen.findByRole('status', { name: 'Cargando cancha' })
      expect(status).toHaveClass('app-loading')
      expect(status).toHaveAttribute('aria-busy', 'true')
      expect(status.closest('.pz-app')).not.toBeNull()
      expect(screen.getByRole('heading', { level: 1, name: '¿Cuánto cuesta jugar aquí?' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Guardar precio' })).not.toBeInTheDocument()
    })

    it('error de red al cargar: aviso con "Reintentar" que vuelve a pedir la cancha', async () => {
      vi.mocked(getVenue)
        .mockRejectedValueOnce(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
        .mockResolvedValueOnce(venue)
      const { user } = renderPrice()

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent(NETWORK_ERROR_MESSAGE)
      expect(screen.queryByRole('button', { name: 'Guardar precio' })).not.toBeInTheDocument()

      await user.click(within(alert).getByRole('button', { name: 'Reintentar' }))
      expect(await screen.findByLabelText('Precio por hora (CLP)')).toBeInTheDocument()
      expect(getVenue).toHaveBeenCalledTimes(2)
    })

    it('error que no es de la API al cargar: mensaje propio, nunca el texto crudo', async () => {
      vi.mocked(getVenue).mockRejectedValue(new TypeError('Failed to fetch'))
      renderPrice()

      expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar la cancha. Intenta de nuevo en unos minutos.')
    })

    it('404: "No encontramos esta cancha" con salida a las canchas', async () => {
      vi.mocked(getVenue).mockRejectedValue(new ApiError('No encontrada', 404))
      renderPrice()

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('No encontramos esta cancha.')
      expect(within(alert).getByRole('link', { name: 'Volver a canchas' })).toHaveAttribute('href', '/venues')
      expect(screen.queryByRole('button', { name: 'Guardar precio' })).not.toBeInTheDocument()
    })

    it('401 al cargar: cierra la sesión', async () => {
      vi.mocked(getVenue).mockRejectedValue(new ApiError('Sesión inválida o expirada', 401))
      const { logout } = renderPrice()

      await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
  })

  describe('AC2 · campos', () => {
    it('cancha sin precio (o backend que aún no lo devuelve): campos vacíos, sin formato y sin vista previa', async () => {
      renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      expect(priceInput()).toHaveValue('')
      expect(priceInput()).toHaveAttribute('inputmode', 'numeric')
      expect(priceInput()).toHaveClass('pzl-input')
      expect(noteInput()).toHaveValue('')
      expect(noteInput()).toHaveAttribute('maxlength', '80')
      expect(noteInput()).toHaveAttribute('placeholder', 'Ej: incluye petos y balón')
      expect(within(formatGroup()).getAllByRole('button').map((button) => button.textContent)).toEqual([
        'Fútbol 5',
        'Fútbol 7',
        'Fútbol 11',
      ])
      for (const button of within(formatGroup()).getAllByRole('button')) {
        expect(button).toHaveAttribute('aria-pressed', 'false')
        expect(button).toHaveAttribute('type', 'button')
      }
      expect(formatGroup()).toHaveAccessibleDescription(PRICE_FORMAT_HINT)
      expect(preview()).not.toBeInTheDocument()
      expect(screen.queryByText(PRICE_REMOVE_NOTICE)).not.toBeInTheDocument()
      expect(
        screen.getByText('Si el precio cambia según el horario, deja el más común. Puedes dejarlo vacío y no se mostrará.'),
      ).toBeInTheDocument()
    })

    it.each([
      ['price: null', { ...venue, price: null }],
      ['un price ilegible', { ...venue, price: { perHour: 'gratis' } } as unknown as VenueDetail],
    ])('cancha con %s: se trata como sin precio', async (_label, data) => {
      vi.mocked(getVenue).mockResolvedValue(data)
      renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      expect(priceInput()).toHaveValue('')
      expect(preview()).not.toBeInTheDocument()
    })

    it('cancha con precio: precarga precio, formato y detalle, y muestra la vista previa', async () => {
      vi.mocked(getVenue).mockResolvedValue(withPrice)
      renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      expect(priceInput()).toHaveValue('25000')
      expect(formatButton('Fútbol 7')).toHaveAttribute('aria-pressed', 'true')
      expect(formatButton('Fútbol 5')).toHaveAttribute('aria-pressed', 'false')
      expect(noteInput()).toHaveValue('Incluye petos y balón')
      expect(screen.getByText('21/80 caracteres')).toBeInTheDocument()
      expect(preview()).toHaveTextContent('Partido de 90 min: $37.500')
      expect(preview()).toHaveTextContent('Entre 14 jugadores: $2.679 cada uno')
      expect(preview()).toHaveTextContent('Incluye petos y balón')
    })

    it('el formato es opcional: tocar el elegido lo quita; elegir otro lo reemplaza', async () => {
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.click(formatButton('Fútbol 7'))
      expect(formatButton('Fútbol 7')).toHaveAttribute('aria-pressed', 'true')
      await user.click(formatButton('Fútbol 11'))
      expect(formatButton('Fútbol 11')).toHaveAttribute('aria-pressed', 'true')
      expect(formatButton('Fútbol 7')).toHaveAttribute('aria-pressed', 'false')
      await user.click(formatButton('Fútbol 11'))
      for (const button of within(formatGroup()).getAllByRole('button')) {
        expect(button).toHaveAttribute('aria-pressed', 'false')
      }
    })

    it('cancha sin fútbol: no se ofrece el formato (F5 / F7 / F11 es de fútbol) y solo viaja el precio', async () => {
      vi.mocked(getVenue).mockResolvedValue({ ...venue, sports: ['basquetbol'] })
      vi.mocked(updateVenue).mockRejectedValueOnce(
        new ApiError('Datos de cancha inválidos', 400, [{ field: 'price.format', message: 'Formato no válido' }]),
      )
      vi.mocked(updateVenue).mockResolvedValueOnce(venue)
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      expect(screen.queryByRole('group', { name: '¿Para qué formato? (opcional)' })).not.toBeInTheDocument()
      await user.type(priceInput(), '18000')
      expect(preview()).toHaveTextContent('Partido de 90 min: $27.000')
      expect(preview()).not.toHaveTextContent('jugadores')

      // Un error de `format` sin el grupo en pantalla cae en el aviso general.
      await user.click(saveButton())
      expect(await screen.findByRole('alert')).toHaveTextContent(PRICE_SAVE_ERROR)

      await user.click(saveButton())
      await waitFor(() => expect(updateVenue).toHaveBeenCalledTimes(2))
      expect(vi.mocked(updateVenue).mock.calls[1]).toEqual(['v-1', { price: { perHour: 18000 } }, 'at-1'])
    })

    it('cancha sin fútbol que ya tiene formato guardado: se muestra para poder quitarlo', async () => {
      vi.mocked(getVenue).mockResolvedValue({
        ...venue,
        sports: ['basquetbol'],
        price: { perHour: 18000, format: 'f5', note: null },
      })
      vi.mocked(updateVenue).mockResolvedValue(venue)
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      expect(formatButton('Fútbol 5')).toHaveAttribute('aria-pressed', 'true')
      await user.click(formatButton('Fútbol 5'))
      await user.click(saveButton())

      await waitFor(() => expect(updateVenue).toHaveBeenCalledWith('v-1', { price: { perHour: 18000 } }, 'at-1'))
    })

    it('el formato se maneja con el teclado (Tab y Espacio o Enter)', async () => {
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      priceInput().focus()
      await user.tab()
      expect(formatButton('Fútbol 5')).toHaveFocus()
      await user.tab()
      await user.keyboard(' ')
      expect(formatButton('Fútbol 7')).toHaveAttribute('aria-pressed', 'true')
      await user.keyboard('{Enter}')
      expect(formatButton('Fútbol 7')).toHaveAttribute('aria-pressed', 'false')
      expect(updateVenue).not.toHaveBeenCalled()
    })
  })

  describe('AC3 · vista previa "Así lo verá el capitán"', () => {
    it('aparece al escribir un precio válido: 90 min = precio × 1,5, sin cuota mientras no haya formato', async () => {
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), '25000')

      expect(preview()).toHaveTextContent('Partido de 90 min: $37.500')
      expect(preview()).not.toHaveTextContent('jugadores')
    })

    it.each([
      ['Fútbol 5', 'Entre 10 jugadores: $3.750 cada uno'],
      ['Fútbol 7', 'Entre 14 jugadores: $2.679 cada uno'],
      ['Fútbol 11', 'Entre 22 jugadores: $1.705 cada uno'],
    ])('con %s: %s', async (format, line) => {
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), '25.000')
      await user.click(formatButton(format))

      expect(preview()).toHaveTextContent('Partido de 90 min: $37.500')
      expect(preview()).toHaveTextContent(line)
    })

    it('se actualiza con cada cambio y muestra el detalle recortado', async () => {
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), '20000')
      await user.click(formatButton('Fútbol 5'))
      expect(preview()).toHaveTextContent('Partido de 90 min: $30.000')
      expect(preview()).toHaveTextContent('Entre 10 jugadores: $3.000 cada uno')

      await user.type(priceInput(), '0')
      expect(preview()).toHaveTextContent('Partido de 90 min: $300.000')
      expect(preview()).toHaveTextContent('Entre 10 jugadores: $30.000 cada uno')

      await user.type(noteInput(), '  Con camarines ')
      expect(within(preview() as HTMLElement).getByText('Con camarines')).toBeInTheDocument()
    })

    it('sin precio, o con uno que no se entiende, no se muestra nada', async () => {
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.click(formatButton('Fútbol 7'))
      await user.type(noteInput(), 'Incluye petos')
      expect(preview()).not.toBeInTheDocument()

      await user.type(priceInput(), 'abc')
      expect(preview()).not.toBeInTheDocument()

      await user.clear(priceInput())
      await user.type(priceInput(), '2000000')
      expect(preview()).not.toBeInTheDocument()
    })

    it('al vaciar el precio de una cancha que ya tenía, avisa que guardar lo quita', async () => {
      vi.mocked(getVenue).mockResolvedValue(withPrice)
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')
      expect(screen.queryByText(PRICE_REMOVE_NOTICE)).not.toBeInTheDocument()

      await user.clear(priceInput())

      expect(preview()).not.toBeInTheDocument()
      expect(screen.getByText(PRICE_REMOVE_NOTICE)).toBeInTheDocument()
    })
  })

  describe('guardar · PATCH /api/venues/:venueId con el cuerpo exacto', () => {
    it('solo precio: { price: { perHour } }, aviso y vuelta al detalle', async () => {
      vi.mocked(updateVenue).mockResolvedValue({ ...venue, price: { perHour: 25000, format: null, note: null } })
      const { user, router } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), '$25.000')
      await user.click(saveButton())

      await expectDetail(router)
      expect(updateVenue).toHaveBeenCalledTimes(1)
      expect(updateVenue).toHaveBeenCalledWith('v-1', { price: { perHour: 25000 } }, 'at-1')
      expect(screen.getByText(PRICE_SAVED_TEXT)).toBeInTheDocument()
    })

    it('precio, formato y detalle: el detalle viaja recortado', async () => {
      vi.mocked(updateVenue).mockResolvedValue(withPrice)
      const { user, router } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), '25000')
      await user.click(formatButton('Fútbol 7'))
      await user.type(noteInput(), '  Incluye petos y balón  ')
      await user.click(saveButton())

      await expectDetail(router)
      expect(vi.mocked(updateVenue).mock.calls[0]).toEqual([
        'v-1',
        { price: { perHour: 25000, format: 'f7', note: 'Incluye petos y balón' } },
        'at-1',
      ])
    })

    it('quitar el formato y el detalle de un precio existente: ya no viajan', async () => {
      vi.mocked(getVenue).mockResolvedValue(withPrice)
      vi.mocked(updateVenue).mockResolvedValue({ ...venue, price: { perHour: 30000, format: null, note: null } })
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.clear(priceInput())
      await user.type(priceInput(), '30000')
      await user.click(formatButton('Fútbol 7'))
      await user.clear(noteInput())
      await user.click(saveButton())

      await waitFor(() => expect(updateVenue).toHaveBeenCalled())
      expect(vi.mocked(updateVenue).mock.calls[0][1]).toEqual({ price: { perHour: 30000 } })
    })

    it('AC2: vacío = quitar el precio → { price: null }, aunque queden formato y detalle', async () => {
      vi.mocked(getVenue).mockResolvedValue(withPrice)
      vi.mocked(updateVenue).mockResolvedValue({ ...venue, price: null })
      const { user, router } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.clear(priceInput())
      await user.click(saveButton())

      await waitFor(() => expect(updateVenue).toHaveBeenCalledWith('v-1', { price: null }, 'at-1'))
      await waitFor(() => expect(router.state.location.pathname).toBe('/venues/v-1'))
      expect(await screen.findByText(PRICE_REMOVED_TEXT)).toBeInTheDocument()
    })

    it('sin cambios (cancha sin precio y campo vacío) no llama a la API: avisa y vuelve', async () => {
      const { user, router } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.click(formatButton('Fútbol 7'))
      await user.click(saveButton())

      await expectDetail(router)
      expect(updateVenue).not.toHaveBeenCalled()
      expect(screen.getByText(PRICE_UNCHANGED_TEXT)).toBeInTheDocument()
    })

    it('sin cambios sobre un precio existente tampoco llama a la API', async () => {
      vi.mocked(getVenue).mockResolvedValue(withPrice)
      const { user, router } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.click(saveButton())

      await expectDetail(router)
      expect(updateVenue).not.toHaveBeenCalled()
    })

    it('Enter en el campo de precio envía el formulario', async () => {
      vi.mocked(updateVenue).mockResolvedValue(venue)
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), '18000{Enter}')

      await waitFor(() => expect(updateVenue).toHaveBeenCalledWith('v-1', { price: { perHour: 18000 } }, 'at-1'))
    })

    it('guardar invalida el listado recordado del selector de canchas', async () => {
      vi.mocked(updateVenue).mockResolvedValue(venue)
      rememberSelector('usr-1', {
        list: { key: 'futbol||team-1|0', venues: [{ ...venue }], total: 1, seq: 1 },
        venueId: 'v-1',
      })
      expect(getSelectorMemory('usr-1').list).not.toBeNull()
      const { user, router } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), '25000')
      await user.click(saveButton())

      await waitFor(() => expect(router.state.location.pathname).toBe('/venues/v-1'))
      expect(getSelectorMemory('usr-1').list).toBeNull()
    })
  })

  describe('AC6 · guardado y errores', () => {
    it('mientras guarda: botón "Guardando…" deshabilitado, campos bloqueados y un solo PATCH', async () => {
      let resolveSave: (value: VenueDetail) => void = () => undefined
      vi.mocked(updateVenue).mockImplementation(
        () =>
          new Promise<VenueDetail>((resolve) => {
            resolveSave = resolve
          }),
      )
      const { user, router } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), '25000')
      await user.click(saveButton())

      const busy = await screen.findByRole('button', { name: 'Guardando…' })
      expect(busy).toBeDisabled()
      expect(priceInput()).toBeDisabled()
      expect(noteInput()).toBeDisabled()
      for (const button of within(formatGroup()).getAllByRole('button')) expect(button).toBeDisabled()

      resolveSave(venue)
      await expectDetail(router)
      expect(updateVenue).toHaveBeenCalledTimes(1)
    })

    it.each([
      ['abc', PRICE_INVALID_ERROR],
      ['25,5', PRICE_INVALID_ERROR],
      ['0', PRICE_RANGE_ERROR],
      ['1000001', PRICE_RANGE_ERROR],
    ])('precio "%s": error bajo el campo, foco en él y sin llamar a la API', async (typed, message) => {
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), typed)
      await user.click(saveButton())

      expect(await screen.findByText(message)).toBeInTheDocument()
      expect(priceInput()).toHaveFocus()
      expect(priceInput()).toHaveAttribute('aria-invalid', 'true')
      expect(updateVenue).not.toHaveBeenCalled()

      // Corregirlo limpia el error.
      await user.clear(priceInput())
      expect(screen.queryByText(message)).not.toBeInTheDocument()
    })

    it('detalle guardado con más de 80 caracteres: error bajo el campo y sin llamar a la API', async () => {
      const longNote = 'x'.repeat(81)
      vi.mocked(getVenue).mockResolvedValue({ ...venue, price: { perHour: 25000, format: null, note: longNote } })
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), '0')
      await user.click(saveButton())

      expect(await screen.findByText('El detalle puede tener hasta 80 caracteres.')).toBeInTheDocument()
      expect(noteInput()).toHaveFocus()
      expect(updateVenue).not.toHaveBeenCalled()
    })

    it.each([
      ['price.perHour', 'Precio por hora (CLP)'],
      ['perHour', 'Precio por hora (CLP)'],
      ['price', 'Precio por hora (CLP)'],
      ['price.note', 'Detalle (opcional)'],
      ['note', 'Detalle (opcional)'],
    ])('400 del backend en `%s`: el mensaje va bajo "%s" y recibe el foco', async (field, label) => {
      vi.mocked(updateVenue).mockRejectedValue(
        new ApiError('Datos de cancha inválidos', 400, [{ field, message: 'Valor no permitido' }]),
      )
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), '25000')
      await user.type(noteInput(), 'Incluye petos')
      await user.click(saveButton())

      expect(await screen.findByText('Valor no permitido')).toBeInTheDocument()
      await waitFor(() => expect(screen.getByLabelText(label)).toHaveFocus())
      expect(screen.getByLabelText(label)).toHaveAttribute('aria-invalid', 'true')
      expect(saveButton()).toBeEnabled()
    })

    it('400 del backend en `price.format`: el mensaje va en el grupo de formato y se limpia al elegir otro', async () => {
      vi.mocked(updateVenue).mockRejectedValue(
        new ApiError('Datos de cancha inválidos', 400, [{ field: 'price.format', message: 'Formato no válido' }]),
      )
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), '25000')
      await user.click(formatButton('Fútbol 7'))
      await user.click(saveButton())

      expect(await screen.findByText('Formato no válido')).toBeInTheDocument()
      await waitFor(() => expect(formatGroup()).toHaveFocus())
      expect(formatGroup()).toHaveAccessibleDescription(`${PRICE_FORMAT_HINT} Formato no válido`)

      await user.click(formatButton('Fútbol 5'))
      expect(screen.queryByText('Formato no válido')).not.toBeInTheDocument()
    })

    it('422 OFFENSIVE_CONTENT: el mensaje va bajo el detalle, que conserva lo escrito y recibe el foco', async () => {
      vi.mocked(updateVenue).mockRejectedValue(
        new ApiError('Eso no se publica.', 422, [{ field: 'body', code: 'OFFENSIVE_CONTENT', message: 'Eso no se publica.' }]),
      )
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), '25000')
      await user.type(noteInput(), 'texto grosero')
      await user.click(saveButton())

      expect(await screen.findByText('Eso no se publica.')).toBeInTheDocument()
      await waitFor(() => expect(noteInput()).toHaveFocus())
      expect(noteInput()).toHaveValue('texto grosero')
      expect(noteInput()).toHaveAttribute('aria-invalid', 'true')
    })

    it('422 OFFENSIVE_CONTENT sin mensaje del servidor: texto propio', async () => {
      vi.mocked(updateVenue).mockRejectedValue(
        new ApiError('', 422, [{ field: 'price.detalle', code: 'OFFENSIVE_CONTENT', message: '' }]),
      )
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), '25000')
      await user.type(noteInput(), 'texto grosero')
      await user.click(saveButton())

      expect(await screen.findByText(PRICE_NOTE_OFFENSIVE)).toBeInTheDocument()
    })

    it('backend que aún no conoce `price` (400 en `body`): aviso propio, el formulario sigue intacto', async () => {
      vi.mocked(updateVenue).mockRejectedValue(
        new ApiError('Datos de cancha inválidos', 400, [
          { field: 'body', message: 'Debes enviar al menos un campo para actualizar' },
        ]),
      )
      const { user, router } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), '25000')
      await user.click(saveButton())

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent(PRICE_SAVE_ERROR)
      expect(alert).not.toHaveTextContent('Datos de cancha inválidos')
      expect(within(alert).queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/venues/v-1/precio')
      expect(priceInput()).toHaveValue('25000')
      expect(saveButton()).toBeEnabled()
    })

    it.each([
      [403, 'Solo el dueño puede editar la cancha'],
      [409, 'La cancha está archivada'],
    ])('%i: muestra el mensaje del servidor, sin "Reintentar"', async (status, message) => {
      vi.mocked(updateVenue).mockRejectedValue(new ApiError(message, status))
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), '25000')
      await user.click(saveButton())

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent(message)
      expect(within(alert).queryByRole('button')).not.toBeInTheDocument()
    })

    it('error de red al guardar: aviso con "Reintentar" que reenvía el mismo cuerpo', async () => {
      const scrollIntoView = vi.fn()
      HTMLElement.prototype.scrollIntoView = scrollIntoView
      try {
        vi.mocked(updateVenue)
          .mockRejectedValueOnce(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
          .mockResolvedValueOnce(venue)
        const { user, router } = renderPrice()
        await screen.findByLabelText('Precio por hora (CLP)')

        await user.type(priceInput(), '25000')
        await user.click(formatButton('Fútbol 11'))
        await user.click(saveButton())

        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent(NETWORK_ERROR_MESSAGE)
        // El botón vive en la barra fija: el aviso se lleva a la vista.
        await waitFor(() => expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' }))
        expect(priceInput()).toHaveValue('25000')
        // El aviso no suma un segundo botón azul.
        expect(document.querySelectorAll('.pzc-cta')).toHaveLength(1)

        await user.click(within(alert).getByRole('button', { name: 'Reintentar' }))
        await expectDetail(router)
        expect(updateVenue).toHaveBeenCalledTimes(2)
        expect(vi.mocked(updateVenue).mock.calls[1]).toEqual(['v-1', { price: { perHour: 25000, format: 'f11' } }, 'at-1'])
      } finally {
        delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView
      }
    })

    it('error 500 y error que no es de la API: aviso con "Reintentar" y texto propio si hace falta', async () => {
      vi.mocked(updateVenue)
        .mockRejectedValueOnce(new ApiError('Error interno', 500))
        .mockRejectedValueOnce(new TypeError('x is not a function'))
      const { user } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), '25000')
      await user.click(saveButton())
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Error interno')

      await user.click(within(alert).getByRole('button', { name: 'Reintentar' }))
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(PRICE_SAVE_ERROR))
      expect(within(screen.getByRole('alert')).getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
    })

    it('401 al guardar: cierra la sesión y no muestra un error', async () => {
      vi.mocked(updateVenue).mockRejectedValue(new ApiError('Sesión inválida o expirada', 401))
      const { user, logout } = renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      await user.type(priceInput(), '25000')
      await user.click(saveButton())

      await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
  })

  describe('AC6 · accesibilidad y reglas de diseño', () => {
    it('un solo botón azul en la vista: el de guardar, en la barra fija y dentro del formulario', async () => {
      vi.mocked(getVenue).mockResolvedValue(withPrice)
      renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      const blue = document.querySelectorAll('.pzc-cta')
      expect(blue).toHaveLength(1)
      expect(blue[0]).toBe(saveButton())
      expect(blue[0]).toHaveAttribute('type', 'submit')
      expect(blue[0].closest('.pzc-dock')).not.toBeNull()
      expect(blue[0].closest('form')).not.toBeNull()
    })

    it('controles reales y con nombre; sin clases del sistema anterior', async () => {
      vi.mocked(getVenue).mockResolvedValue(withPrice)
      renderPrice()
      await screen.findByLabelText('Precio por hora (CLP)')

      expect(priceInput().tagName).toBe('INPUT')
      expect(noteInput().tagName).toBe('INPUT')
      expect(formatGroup().tagName).toBe('FIELDSET')
      expect(preview()?.querySelector('h2')).toHaveTextContent('Así lo verá el capitán')

      const main = screen.getByRole('main')
      const legacy = /(^|\s)(text-tiza|bg-superficie|rounded-cancha|shadow-pintada|text-asfalto|bg-cancha|bg-losa)(\s|$)/
      for (const el of [main, ...Array.from(main.querySelectorAll('[class]'))]) {
        expect(el.getAttribute('class') ?? '').not.toMatch(legacy)
      }
    })
  })
})
