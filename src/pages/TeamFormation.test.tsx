import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../context/AuthProvider'
import type { EscenaOptions } from '../features/formacion/escena'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { refresh } from '../services/auth'
import { getTeamFormation, saveTeamFormation } from '../services/formation'
import type { SavedFormation } from '../services/formation'
import { getTeam } from '../services/teams'
import { PLAYER_ID, makeAccessToken, makeTeamDetail } from '../test/teams-fixtures'
import { FORMATION_DENIED, FORMATION_PLAYER_NOTE, FORMATION_SAVED } from './TeamFormation'

vi.mock('../services/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  loginWithGoogle: vi.fn(),
  refresh: vi.fn(),
  logout: vi.fn(),
}))
vi.mock('../services/teams', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/teams')>()),
  getTeam: vi.fn(),
}))
vi.mock('../services/formation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/formation')>()),
  getTeamFormation: vi.fn(),
  saveTeamFormation: vi.fn(),
}))

/** Escena falsa: jsdom no tiene WebGL. Guarda las opciones para simular arrastres. */
const scene = vi.hoisted(() => ({
  options: null as EscenaOptions | null,
  setTokens: vi.fn(),
  setCamera: vi.fn(),
  setSelected: vi.fn(),
  dispose: vi.fn(),
  fail: false,
}))
vi.mock('../features/formacion/escena', () => ({
  createEscena: (_canvas: HTMLCanvasElement, options: EscenaOptions) => {
    if (scene.fail) throw new Error('sin WebGL')
    scene.options = options
    return {
      setTokens: scene.setTokens,
      setCamera: scene.setCamera,
      setSelected: scene.setSelected,
      resize: vi.fn(),
      dispose: scene.dispose,
    }
  },
}))

function renderAt(path = '/teams/team-1/formacion') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const view = render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return { router, ...view }
}

async function ready(): Promise<void> {
  await screen.findByRole('heading', { level: 2, name: 'La pizarra' })
  await waitFor(() => expect(scene.setTokens).toHaveBeenCalled())
}

function savedFormation(): SavedFormation {
  return {
    format: 'f5',
    base: '2-2',
    updatedAt: '2026-11-20T21:00:00.000Z',
    slots: [
      { index: 0, pos: 'ARQ', x: 6, y: 50, userId: 'usr-2' },
      { index: 1, pos: 'DEF', x: 22, y: 33.33, userId: 'usr-1' },
      { index: 2, pos: 'DEF', x: 22, y: 66.67, userId: null },
      { index: 3, pos: 'DEL', x: 74, y: 33.33, userId: null },
      { index: 4, pos: 'DEL', x: 74, y: 66.67, userId: null },
    ],
  }
}

describe('Pizarra táctica (/teams/:teamId/formacion) · SCRUM-203', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    scene.options = null
    scene.fail = false
    vi.mocked(refresh).mockResolvedValue({ accessToken: makeAccessToken() })
    vi.mocked(getTeam).mockResolvedValue(makeTeamDetail({ format: 'f7' }))
    vi.mocked(getTeamFormation).mockResolvedValue(null)
    vi.mocked(saveTeamFormation).mockImplementation(async (_token, _team, input) => ({
      ...input,
      updatedAt: '2026-11-20T21:05:00.000Z',
      slots: input.slots.map((slot, index) => ({ ...slot, index, pos: 'MED' as const })),
    }))
  })

  it('sin formación guardada: F7 del equipo, primera base, capitán y jugador ubicados', async () => {
    renderAt()
    await ready()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Los Pumas · 2-3-1')
    expect(screen.getByRole('button', { name: 'Fútbol 7' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByText('2 de 7 titulares').length).toBeGreaterThan(0)
    const lineup = screen.getByRole('list', { name: '' }) // primera lista: alineación
    expect(within(lineup).getAllByRole('listitem')).toHaveLength(7)
    expect(screen.queryByText('Posiciones personalizadas')).not.toBeInTheDocument()
  })

  it('formación guardada: la pinta tal cual y guardar manda el mismo body', async () => {
    vi.mocked(getTeamFormation).mockResolvedValue(savedFormation())
    renderAt()
    await ready()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('2-2')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar formación' }))
    await waitFor(() => expect(saveTeamFormation).toHaveBeenCalledTimes(1))
    expect(vi.mocked(saveTeamFormation).mock.calls[0][2]).toEqual({
      format: 'f5',
      base: '2-2',
      slots: savedFormation().slots.map(({ x, y, userId }) => ({ x, y, userId })),
    })
    expect(await screen.findByText(FORMATION_SAVED)).toBeInTheDocument()
  })

  it('cambiar formato y formación: fichas animadas a su lugar y chip fuera', async () => {
    renderAt()
    await ready()
    await userEvent.click(screen.getByRole('button', { name: 'Fútbol 11' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('4-4-2')
    await userEvent.click(screen.getByRole('button', { name: /4-3-3/ }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('4-3-3')
    const last = scene.setTokens.mock.calls.at(-1)
    expect(last?.[0]).toHaveLength(11)
    expect(last?.[1]).toBe(true)
  })

  it('arrastrar una ficha (onMove de la escena) marca "Posiciones personalizadas"; Restablecer lo quita', async () => {
    renderAt()
    await ready()
    act(() => scene.options?.onMove(1, 40, 10))
    expect(await screen.findByText('Posiciones personalizadas')).toBeInTheDocument()
    expect(screen.getByText('Tienes cambios sin guardar.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Restablecer' }))
    expect(screen.queryByText('Posiciones personalizadas')).not.toBeInTheDocument()
  })

  it('teclado: "Mover" elige la ficha y las flechas la mueven, con aviso para lector de pantalla', async () => {
    renderAt()
    await ready()
    const mover = screen.getByRole('button', { name: 'Mover ficha de Arquero' })
    await userEvent.click(mover)
    expect(mover).toHaveAttribute('aria-pressed', 'true')
    expect(scene.setSelected).toHaveBeenLastCalledWith(0)
    await userEvent.keyboard('{ArrowRight}{ArrowRight}')
    expect(screen.getByText('Posiciones personalizadas')).toBeInTheDocument()
    expect(screen.getByText('Arquero: Ana, capitán, hacia adelante.')).toBeInTheDocument()
  })

  it('tocar una ficha y después la cancha la mueve sin arrastrar', async () => {
    renderAt()
    await ready()
    act(() => scene.options?.onPick(2))
    expect(scene.setSelected).toHaveBeenLastCalledWith(2)
    act(() => scene.options?.onPlace(50, 50))
    expect(await screen.findByText('Posiciones personalizadas')).toBeInTheDocument()
  })

  it('alineación: "A la banca" y "Agregar" mueven jugadores entre cancha y banca', async () => {
    renderAt()
    await ready()
    await userEvent.click(screen.getByRole('button', { name: 'Pasar a la banca a quien juega de Defensa 1' }))
    expect(screen.getByText('1 suplente')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Agregar jugador de Delantero' }), PLAYER_ID)
    expect(screen.getByText('0 suplentes')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Guardar formación' }))
    await waitFor(() => expect(saveTeamFormation).toHaveBeenCalled())
    const body = vi.mocked(saveTeamFormation).mock.calls[0][2]
    expect(body.slots[1].userId).toBeNull()
    expect(body.slots[6].userId).toBe(PLAYER_ID)
  })

  it('jugador: solo lectura, sin guardar ni arrastre', async () => {
    vi.mocked(refresh).mockResolvedValue({ accessToken: makeAccessToken(PLAYER_ID) })
    renderAt()
    await ready()
    expect(screen.getByText(FORMATION_PLAYER_NOTE)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Guardar formación' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Mover ficha/ })).not.toBeInTheDocument()
    expect(scene.options?.interactive).toBe(false)
    expect(screen.getByRole('link', { name: 'Volver al equipo' })).toHaveAttribute('href', '/teams/team-1')
  })

  it('sin WebGL: mensaje de respaldo y la lista sigue funcionando', async () => {
    scene.fail = true
    renderAt()
    expect(await screen.findByText(/no puede mostrar la cancha 3D/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mover ficha de Arquero' })).toBeInTheDocument()
  })

  it('no miembro (404): mensaje sin reintentar', async () => {
    vi.mocked(getTeamFormation).mockRejectedValue(new ApiError('Equipo no encontrado', 404))
    renderAt()
    expect(await screen.findByText(FORMATION_DENIED)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument()
  })

  it('al salir de la pantalla libera la escena', async () => {
    const { unmount } = renderAt()
    await ready()
    unmount()
    expect(scene.dispose).toHaveBeenCalled()
  })
})
