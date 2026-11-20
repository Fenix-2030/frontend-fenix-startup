import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { getCachedComunas, getComunas } from '../services/comunas'
import { createVenue, getVenue } from '../services/venues'
import type { VenueDetail } from '../services/venues'
import { COMUNAS_FIXTURE, pickComuna } from '../test/comunas-fixtures'
import { fillField } from '../test/fill-field'

/*
 * SCRUM-210: cada test recorre los 4 pasos del formulario dentro del router completo. Es trabajo de
 * CPU (render, eventos y consultas por rol en jsdom), sin esperas de tiempo real: ~1 s de CPU por
 * test. El runner self-hosted (WSL) reparte la CPU entre hasta 15 archivos en paralelo y además su
 * velocidad cambia de una corrida a otra: en 8 jobs del 17-11 la misma suite tardó entre 58 y 135 s,
 * y el primer test de este archivo 3,6–4,2 s en las corridas verdes y más de 5 s en el resto
 * (detalle en docs/CI.md). Se abarató el test (los datos de preparación se pegan, ver
 * `fillField`) y, como en SCRUM-155 (NewMatch.test.tsx), el archivo usa un tope de 15 s: un test
 * colgado sigue fallando, y uno lento por el runner no.
 */
vi.setConfig({ testTimeout: 15_000 })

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

const anaUser = {
  id: 'usr-1',
  email: 'ana@example.com',
  nombre: 'Ana',
  createdAt: '2026-10-20T00:00:00.000Z',
}

const venueDetail: VenueDetail = {
  id: 'v-1',
  name: 'Cancha Los Robles',
  sports: ['futbol'],
  city: 'Córdoba',
  address: 'Av. Siempre Viva 742',
  photos: ['https://cdn.example.com/f1.jpg'],
  lat: null,
  lng: null,
  archived: false,
  createdAt: '2026-10-20T00:00:00.000Z',
  updatedAt: '2026-10-20T00:00:00.000Z',
  owner: { id: 'usr-1', nombre: 'Ana' },
}

function renderPath(path: string): { logout: ReturnType<typeof vi.fn> } {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const logout = vi.fn()
  render(
    <ToastProvider>
      <AuthContext.Provider
        value={{
          user: anaUser,
          accessToken: 'at-1',
          status: 'ready',
          login: vi.fn(),
          register: vi.fn(),
          loginWithGoogle: vi.fn(),
          logout,
          updateUser: vi.fn(),
        }}
      >
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </ToastProvider>,
  )
  return { logout }
}

// SCRUM-210: los datos de preparación se pegan (un `input` por campo) en vez de teclearse letra a
// letra; el buscador de comunas sí se teclea (`pickComuna`), porque ahí se prueba el filtro.
async function completeForm(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await fillField(user, screen.getByLabelText('Nombre de la cancha'), 'Cancha Los Robles')
  await user.click(screen.getByRole('button', { name: 'Fútbol' }))
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
  await fillField(user, screen.getByLabelText('Ciudad'), 'Córdoba')
  await pickComuna(user, 'Comuna', 'nunoa', 'Ñuñoa')
  await fillField(user, screen.getByLabelText('Dirección'), 'Av. Siempre Viva 742')
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
  await fillField(user, screen.getByLabelText('URL de la foto'), 'https://cdn.example.com/f1.jpg')
  await user.click(screen.getByRole('button', { name: 'Agregar' }))
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
}

describe('NewVenue (AC-F1, AC-F3)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
    vi.mocked(getCachedComunas).mockReturnValue(null)
  })

  it('completa los 4 pasos, hace POST con el body exacto y navega al detalle con toast (AC-F1)', async () => {
    const user = userEvent.setup()
    vi.mocked(createVenue).mockResolvedValue(venueDetail)
    vi.mocked(getVenue).mockResolvedValue(venueDetail)
    renderPath('/venues/new')

    await completeForm(user)
    await user.click(screen.getByRole('button', { name: 'Confirmar registro' }))

    expect(createVenue).toHaveBeenCalledTimes(1)
    expect(createVenue).toHaveBeenCalledWith(
      {
        name: 'Cancha Los Robles',
        sports: ['futbol'],
        city: 'Córdoba',
        address: 'Av. Siempre Viva 742',
        comunaId: 'nunoa',
        photos: ['https://cdn.example.com/f1.jpg'],
      },
      'at-1',
    )

    expect(await screen.findByRole('heading', { level: 1, name: 'Cancha Los Robles' })).toBeInTheDocument()
    expect(screen.getByText('Cancha registrada')).toBeInTheDocument()
  })

  it('ante un 400 con errors[] marca los campos y NO navega (AC-F3)', async () => {
    const user = userEvent.setup()
    vi.mocked(createVenue).mockRejectedValue(
      new ApiError('Datos de cancha inválidos', 400, [{ field: 'city', message: 'La ciudad es obligatoria' }]),
    )
    renderPath('/venues/new')

    await completeForm(user)
    await user.click(screen.getByRole('button', { name: 'Confirmar registro' }))

    expect(await screen.findByText('La ciudad es obligatoria')).toBeInTheDocument()
    expect(screen.getByText('Paso 2 de 4: Ubicación')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Registrar cancha' })).toBeInTheDocument()
  })

  it('ante un 401 limpia la sesión (RequireAuth redirige al login) (AC-F3)', async () => {
    const user = userEvent.setup()
    vi.mocked(createVenue).mockRejectedValue(new ApiError('Sesión inválida o expirada', 401))
    const { logout } = renderPath('/venues/new')

    await completeForm(user)
    await user.click(screen.getByRole('button', { name: 'Confirmar registro' }))

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('heading', { level: 1, name: 'Registrar cancha' })).toBeInTheDocument()
  })

  it('AC-D5: un 400 con errors[comunaId] se muestra junto al campo Comuna en el paso 2', async () => {
    const user = userEvent.setup()
    vi.mocked(createVenue).mockRejectedValue(
      new ApiError('Datos de cancha inválidos', 400, [{ field: 'comunaId', message: 'Comuna inválida: nunoa' }]),
    )
    renderPath('/venues/new')

    await completeForm(user)
    // El catálogo ya quedó en la caché de módulo (como en la app): el selector vuelve listo.
    vi.mocked(getCachedComunas).mockReturnValue(COMUNAS_FIXTURE)
    await user.click(screen.getByRole('button', { name: 'Confirmar registro' }))

    expect(await screen.findByText('Comuna inválida: nunoa')).toBeInTheDocument()
    expect(screen.getByText('Paso 2 de 4: Ubicación')).toBeInTheDocument()
    const combobox = screen.getByRole('combobox', { name: 'Comuna' })
    expect(combobox).toHaveAttribute('aria-invalid', 'true')
    expect(combobox).toHaveFocus()
  })
})
