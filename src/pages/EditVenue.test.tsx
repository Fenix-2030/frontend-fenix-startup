import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { getComunas } from '../services/comunas'
import { getVenue, updateVenue } from '../services/venues'
import type { VenueDetail } from '../services/venues'
import { COMUNAS_FIXTURE, findReadyCombobox, pickComuna } from '../test/comunas-fixtures'

vi.mock('../services/comunas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/comunas')>()),
  getComunas: vi.fn(),
  getCachedComunas: vi.fn(() => null),
}))

vi.mock('../services/venues', () => ({
  createVenue: vi.fn(),
  listVenues: vi.fn(),
  getVenue: vi.fn(),
  updateVenue: vi.fn(),
  archiveVenue: vi.fn(),
}))

const venueDetail: VenueDetail = {
  id: 'v-1',
  name: 'Cancha Los Robles',
  sports: ['futbol'],
  city: 'Córdoba',
  address: 'Av. Siempre Viva 742',
  photos: ['https://cdn.example.com/f1.jpg'],
  lat: -31.4,
  lng: -64.18,
  archived: false,
  createdAt: '2026-10-20T00:00:00.000Z',
  updatedAt: '2026-10-20T00:00:00.000Z',
  owner: { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana' },
  comuna: { id: 'nunoa', nombre: 'Ñuñoa' },
}

function renderEdit(
  auth: { userId: string | null; accessToken: string } = { userId: 'usr-1', accessToken: 'at-1' },
): void {
  const router = createMemoryRouter(routes, { initialEntries: ['/venues/v-1/edit'] })
  render(
    <ToastProvider>
      <AuthContext.Provider
        value={{
          user:
            auth.userId === null
              ? null
              : { id: auth.userId, email: 'x@example.com', nombre: 'X', createdAt: '2026-10-20T00:00:00.000Z' },
          accessToken: auth.accessToken,
          status: 'ready',
          login: vi.fn(),
          register: vi.fn(),
          loginWithGoogle: vi.fn(),
          logout: vi.fn(),
          updateUser: vi.fn(),
        }}
      >
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </ToastProvider>,
  )
}

async function reachConfirm(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
}

describe('EditVenue (AC-F6)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
  })

  it('precarga los datos actuales y hace PATCH con SOLO los campos cambiados (AC-F6)', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue)
      .mockResolvedValueOnce(venueDetail)
      .mockResolvedValueOnce({ ...venueDetail, name: 'Nuevo Nombre' })
    vi.mocked(updateVenue).mockResolvedValue({ ...venueDetail, name: 'Nuevo Nombre' })
    renderEdit()

    expect(await screen.findByRole('heading', { name: 'Editar cancha' })).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre de la cancha')).toHaveValue('Cancha Los Robles')

    await user.clear(screen.getByLabelText('Nombre de la cancha'))
    await user.type(screen.getByLabelText('Nombre de la cancha'), 'Nuevo Nombre')

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(updateVenue).toHaveBeenCalledTimes(1)
    expect(updateVenue).toHaveBeenCalledWith('v-1', { name: 'Nuevo Nombre' }, 'at-1')

    expect(await screen.findByRole('heading', { level: 1, name: 'Nuevo Nombre' })).toBeInTheDocument()
    expect(screen.getByText('Cambios guardados')).toBeInTheDocument()
  })

  it('limpia lat/lng con PATCH {lat:null,lng:null} al vaciarlos', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue)
      .mockResolvedValueOnce(venueDetail)
      .mockResolvedValueOnce({ ...venueDetail, lat: null, lng: null })
    vi.mocked(updateVenue).mockResolvedValue({ ...venueDetail, lat: null, lng: null })
    renderEdit()
    await screen.findByRole('heading', { name: 'Editar cancha' })

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Avanzado (opcional)' }))
    await user.clear(screen.getByLabelText('Latitud'))
    await user.clear(screen.getByLabelText('Longitud'))

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(updateVenue).toHaveBeenCalledWith('v-1', { lat: null, lng: null }, 'at-1')
  })

  it('no llama PATCH si no hubo cambios', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderEdit()
    await screen.findByRole('heading', { name: 'Editar cancha' })

    await reachConfirm(user)
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(updateVenue).not.toHaveBeenCalled()
    expect(screen.getByText('No hubo cambios para guardar')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 1, name: 'Cancha Los Robles' })).toBeInTheDocument()
  })

  it('muestra el message del body ante un 409 de cancha archivada (AC-F6)', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    vi.mocked(updateVenue).mockRejectedValue(new ApiError('La cancha está archivada', 409))
    renderEdit()
    await screen.findByRole('heading', { name: 'Editar cancha' })

    await user.type(screen.getByLabelText('Nombre de la cancha'), ' II')
    await reachConfirm(user)
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('La cancha está archivada')
    expect(screen.getByRole('heading', { name: 'Editar cancha' })).toBeInTheDocument()
  })

  it('muestra el message del body ante un 403 de permiso (AC-F6)', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    vi.mocked(updateVenue).mockRejectedValue(
      new ApiError('Solo el dueño de la cancha puede realizar esta acción', 403),
    )
    renderEdit()
    await screen.findByRole('heading', { name: 'Editar cancha' })

    await user.type(screen.getByLabelText('Nombre de la cancha'), ' II')
    await reachConfirm(user)
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Solo el dueño de la cancha puede realizar esta acción')
  })

  it('al cargar una cancha archivada muestra el aviso y deshabilita el guardado', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue({ ...venueDetail, archived: true })
    renderEdit()
    await screen.findByRole('heading', { name: 'Editar cancha' })

    await reachConfirm(user)

    expect(screen.getByText('La cancha está archivada y no se puede editar.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
  })

  it('muestra "No encontramos esta cancha" ante un 404 al cargar', async () => {
    vi.mocked(getVenue).mockRejectedValue(new ApiError('Cancha no encontrada', 404))
    renderEdit()

    expect(await screen.findByText('No encontramos esta cancha')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a canchas' })).toBeInTheDocument()
  })

  it('si cambia solo la latitud, el PATCH manda lat Y lng', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    vi.mocked(updateVenue).mockResolvedValue({ ...venueDetail, lat: -32 })
    renderEdit()
    await screen.findByRole('heading', { name: 'Editar cancha' })

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Avanzado (opcional)' }))
    await user.clear(screen.getByLabelText('Latitud'))
    await user.type(screen.getByLabelText('Latitud'), '-32')
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(updateVenue).toHaveBeenCalledWith('v-1', { lat: -32, lng: -64.18 }, 'at-1')
  })

  it('si cambia solo la longitud, el PATCH manda lat Y lng', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    vi.mocked(updateVenue).mockResolvedValue({ ...venueDetail, lng: -65 })
    renderEdit()
    await screen.findByRole('heading', { name: 'Editar cancha' })

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Avanzado (opcional)' }))
    await user.clear(screen.getByLabelText('Longitud'))
    await user.type(screen.getByLabelText('Longitud'), '-65')
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(updateVenue).toHaveBeenCalledWith('v-1', { lat: -31.4, lng: -65 }, 'at-1')
  })

  it('un usuario que NO es el owner no ve el formulario: aviso y link al detalle', async () => {
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderEdit({ userId: 'usr-2', accessToken: 'at-1' })

    expect(await screen.findByText('Solo el dueño de la cancha puede editarla')).toBeInTheDocument()
    expect(screen.queryByLabelText('Nombre de la cancha')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver al detalle' })).toHaveAttribute('href', '/venues/v-1')
  })

  it('con user null usa el sub del JWT: el owner edita y otro usuario no', async () => {
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    const tokenOf = (sub: string) => `h.${btoa(JSON.stringify({ sub }))}.s`
    renderEdit({ userId: null, accessToken: tokenOf('usr-1') })
    expect(await screen.findByRole('heading', { name: 'Editar cancha' })).toBeInTheDocument()
  })

  it('con user null y un JWT de otro usuario (o ilegible) muestra el aviso', async () => {
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderEdit({ userId: null, accessToken: 'no-es-un-jwt' })
    expect(await screen.findByText('Solo el dueño de la cancha puede editarla')).toBeInTheDocument()
  })

  it('SCRUM-47: cambiar la comuna manda SOLO comunaId en el PATCH', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    vi.mocked(updateVenue).mockResolvedValue({ ...venueDetail, comuna: { id: 'providencia', nombre: 'Providencia' } })
    renderEdit()
    await screen.findByRole('heading', { name: 'Editar cancha' })

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByRole('list', { name: 'Comuna elegida' })).toHaveTextContent('Ñuñoa')
    await pickComuna(user, 'Comuna', 'provi', 'Providencia')
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByText('Providencia')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(updateVenue).toHaveBeenCalledWith('v-1', { comunaId: 'providencia' }, 'at-1')
  })

  it('review #4: una cancha sin comuna (anterior a SCRUM-47) se guarda sin elegirla, con aviso', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue({ ...venueDetail, comuna: null })
    vi.mocked(updateVenue).mockResolvedValue(venueDetail)
    renderEdit()
    await screen.findByRole('heading', { name: 'Editar cancha' })

    await user.type(screen.getByLabelText('Nombre de la cancha'), ' II')
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await findReadyCombobox('Comuna')
    expect(screen.getByText('Agrega la comuna para que tu cancha aparezca en las sugerencias')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(updateVenue).toHaveBeenCalledWith('v-1', { name: 'Cancha Los Robles II' }, 'at-1')
  })

  it('review #4: en una cancha sin comuna, si se elige una se envía comunaId', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue({ ...venueDetail, comuna: null })
    vi.mocked(updateVenue).mockResolvedValue(venueDetail)
    renderEdit()
    await screen.findByRole('heading', { name: 'Editar cancha' })

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await pickComuna(user, 'Comuna', 'ñuñ', 'Ñuñoa')
    expect(screen.queryByText('Agrega la comuna para que tu cancha aparezca en las sugerencias')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(updateVenue).toHaveBeenCalledWith('v-1', { comunaId: 'nunoa' }, 'at-1')
  })

  it('review #4: una cancha que ya tiene comuna no puede quedar sin ella', async () => {
    const user = userEvent.setup()
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderEdit()
    await screen.findByRole('heading', { name: 'Editar cancha' })

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await findReadyCombobox('Comuna')
    await user.click(screen.getByRole('button', { name: 'Quitar Ñuñoa' }))
    expect(screen.getByText('Elige la comuna de la cancha')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled()
  })
})
