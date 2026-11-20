import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import {
  CALLUP_FAILED_TEXT,
  CALLUP_LATER_LABEL,
  CALLUP_LINK_LABEL,
  CALLUP_NEXT_LABEL,
  MESSAGE_LABEL,
  MESSAGE_LENGTH_ERROR,
  MESSAGE_OFFENSIVE_ERROR,
  NO_PRESELECTION_TEXT,
  PLAN_BOOKING_TEXT,
  PLAN_LATER_TEXT,
  PLAN_NOTE,
  PLAN_TITLE,
  SEND_LABEL,
} from '../features/gestion/convocar'
import { MURO_LINK_LABEL, SENT_STEPS_LABEL } from '../features/gestion/enviado'
import { routes } from '../router'
import { ApiError } from '../services/api'
import { getTeamAvailability } from '../services/availability'
import { saveCallup } from '../services/callup'
import { getCachedComunas, getComunas } from '../services/comunas'
import { cancelMatch, createMatch, getHeadToHead, listMatches } from '../services/matches'
import { getTeam, listRivals, listTeams } from '../services/teams'
import type { MemberView, TeamSummary } from '../services/teams'
import { getVenueOccupancy, listVenues } from '../services/venues'
import { NO_ANSWERS, makeTeamAvailability } from '../test/availability-fixtures'
import { COMUNAS_FIXTURE } from '../test/comunas-fixtures'
import { makeMatchDetail, makeRival, makeVenue, rivalsPage, venuesPage } from '../test/matches-fixtures'
import { captainMember, makeTeamDetail, teamSummary } from '../test/teams-fixtures'

/*
 * Épica SCRUM-213 · Convocatoria antes de enviar (SCRUM-237) y revisión con el plan del partido y
 * el mensaje al rival (SCRUM-238). El flujo sin plantel (vista normal) sigue en NewMatch.test.tsx.
 * Mismo tope de tiempo que ese archivo (runner lento).
 */
vi.setConfig({ testTimeout: 15_000 })

vi.mock('../services/comunas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/comunas')>()),
  getComunas: vi.fn(),
  getCachedComunas: vi.fn(() => null),
}))
vi.mock('../services/teams', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/teams')>()),
  listTeams: vi.fn(),
  getTeam: vi.fn(),
  listRivals: vi.fn(),
}))
vi.mock('../services/venues', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/venues')>()),
  listVenues: vi.fn(),
  getVenue: vi.fn(),
  getVenueOccupancy: vi.fn(),
}))
vi.mock('../services/matches', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/matches')>()),
  listMatches: vi.fn(),
  getHeadToHead: vi.fn(),
  createMatch: vi.fn(),
  cancelMatch: vi.fn(),
}))
vi.mock('../services/availability', () => ({ getTeamAvailability: vi.fn() }))
vi.mock('../services/callup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/callup')>()),
  saveCallup: vi.fn(),
}))

// 12:00 del sábado 1-mar-2031 en Chile: el martes es 4-mar (día 2 de la semana).
const NOW = new Date('2031-03-01T15:00:00.000Z')
const f5: TeamSummary = { ...teamSummary, format: 'f5' }

function member(userId: string, name: string): MemberView {
  return { userId, role: 'jugador', joinedAt: '2026-10-05T00:00:00.000Z', user: { id: userId, email: `${userId}@example.com`, name } }
}
const PLAYERS = [
  member('usr-2', 'Beto'),
  member('usr-3', 'Caro'),
  member('usr-4', 'Dani'),
  member('usr-5', 'Eli'),
  member('usr-6', 'Fede'),
  member('usr-7', 'Gabi'),
]
// Plantel de 7: Ana (capitana) + 6. El martes en la noche pueden todos menos Gabi.
const ROSTER = makeTeamDetail({ format: 'f5', members: [...PLAYERS.slice(0, 2), captainMember, ...PLAYERS.slice(2)] })
const CAN_TUESDAY_NIGHT = [captainMember, ...PLAYERS.slice(0, 5)].map((item) => ({ userId: item.userId, name: item.user.name }))
const AVAILABILITY = makeTeamAvailability(
  { '2-tarde': 3 },
  { membersTotal: 7, membersAnswered: 6 },
  { '2-noche': CAN_TUESDAY_NIGHT },
)

type User = ReturnType<typeof userEvent.setup>

function renderNew() {
  const router = createMemoryRouter(routes, { initialEntries: ['/partidos/nuevo'] })
  render(
    <ToastProvider>
      <AuthContext.Provider
        value={{
          user: { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' },
          accessToken: 'at-1',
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
  return { router, user: userEvent.setup() }
}

const heading = (name: string) => screen.findByRole('heading', { level: 1, name })
const ficha = (name: RegExp) => screen.getByRole('button', { name })
const progress = () => document.querySelectorAll('.pzg-progress__step').length

/** Rival, cancha con precio y martes a las 20:00; queda en el paso que sigue al horario. */
async function pastSlot(user: User) {
  await heading('¿A quién desafías?')
  await user.click(await screen.findByRole('radio', { name: 'Leones' }))
  await user.click(screen.getByRole('button', { name: 'Seguir con Leones' }))
  await heading('¿En qué cancha?')
  await user.click(await screen.findByRole('radio', { name: 'Cancha Ñuñoa' }))
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
  await heading('¿Cuándo se juega?')
  // Con disponibilidad el bloque ya abre en la noche; sin ella parte en el de por defecto.
  fireEvent.click(document.getElementById('match-start-tab-noche') as HTMLElement)
  const eight = await screen.findByRole('radio', { name: '20:00' })
  await waitFor(() => expect(eight).toBeEnabled())
  await user.click(eight)
  await user.click(screen.getByRole('button', { name: 'Siguiente' }))
}

async function toCallup(user: User) {
  await pastSlot(user)
  await heading('¿Quiénes van el martes?')
}

async function toReview(user: User) {
  await toCallup(user)
  await user.click(screen.getByRole('button', { name: CALLUP_NEXT_LABEL }))
  await heading('Tu desafío está listo')
}

/** Valor de una fila del plan ("Convocatoria" → "5 titulares y 1 en banca"); `null` si no está. */
function planRow(label: string): string | null {
  const plan = screen.getByRole('heading', { level: 2, name: PLAN_TITLE }).nextElementSibling as HTMLElement
  const term = within(plan).queryByText(label)
  return term === null ? null : (term.nextElementSibling?.textContent ?? null)
}

describe('/partidos/nuevo · convocatoria, plan del partido y Enviado (SCRUM-237, 238, 239)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    vi.resetAllMocks()
    vi.mocked(getCachedComunas).mockReturnValue(null)
    vi.mocked(getComunas).mockResolvedValue(COMUNAS_FIXTURE)
    vi.mocked(listTeams).mockResolvedValue([f5])
    vi.mocked(getTeam).mockResolvedValue(ROSTER)
    vi.mocked(listRivals).mockResolvedValue(rivalsPage([makeRival('team-2', 'Leones', 2)]))
    vi.mocked(listVenues).mockResolvedValue(
      venuesPage([{ ...makeVenue('v-1', 'Cancha Ñuñoa', true), price: { perHour: 20_000, format: null, note: null } }]),
    )
    vi.mocked(getVenueOccupancy).mockImplementation(async (_token, venueId, { from, days = 2 }) => ({
      venueId,
      from,
      days,
      blocks: [],
    }))
    vi.mocked(getTeamAvailability).mockResolvedValue(AVAILABILITY)
    vi.mocked(getHeadToHead).mockResolvedValue({ teamAWins: 0, teamBWins: 0, draws: 0, played: 0 })
    vi.mocked(listMatches).mockResolvedValue({ matches: [], total: 0, limit: 50, offset: 0 })
    vi.mocked(createMatch).mockResolvedValue(makeMatchDetail({ id: 'm-1' }))
    vi.mocked(saveCallup).mockResolvedValue({} as Awaited<ReturnType<typeof saveCallup>>)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('paso de convocatoria (SCRUM-237)', () => {
    it('con plantel, el flujo suma el paso: parte con los que pueden a esa hora, titulares hasta el formato', async () => {
      const { user } = renderNew()
      await heading('¿A quién desafías?')
      await waitFor(() => expect(progress()).toBe(4))
      expect(getTeam).toHaveBeenCalledWith('at-1', 'team-1', expect.any(AbortSignal))
      await toCallup(user)
      expect(screen.getByText('Paso 4 de 4')).toBeInTheDocument()
      // Como en el horario, el cartel compacto deja el alto de la pantalla a las fichas.
      expect(screen.getByTestId('cartel-mini')).toHaveTextContent('Los Pumas vs Leones')
      expect(screen.getByText('5 de 5 titulares · 1 en banca')).toBeInTheDocument()
      // La capitana va primero; los que pueden, en el orden del plantel.
      const names = screen
        .getAllByRole('button', { name: /Toca para/ })
        .map((button) => button.getAttribute('aria-label')?.split(',')[0])
      expect(names).toEqual(['Ana', 'Beto', 'Caro', 'Dani', 'Eli', 'Fede', 'Gabi'])
      expect(ficha(/^Ana, capitán, titular/)).toBeInTheDocument()
      expect(ficha(/^Eli, titular/)).toBeInTheDocument()
      expect(ficha(/^Fede, en la banca/)).toBeInTheDocument()
      expect(ficha(/^Gabi, fuera de la convocatoria/)).toBeInTheDocument()
      expect(screen.getByText('No marcó que puede el martes: Gabi.')).toBeInTheDocument()
      expect(screen.getByText('Les avisamos a los 6 cuando el rival acepte.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: CALLUP_NEXT_LABEL })).toHaveClass('pzc-cta')
    })

    it('un toque mueve la ficha: banca → fuera → titular, y el conteo lo sigue', async () => {
      const { user } = renderNew()
      await toCallup(user)
      await user.click(ficha(/^Fede, en la banca/))
      expect(ficha(/^Fede, fuera de la convocatoria/)).toBeInTheDocument()
      expect(screen.getByText('5 de 5 titulares · 0 en banca')).toBeInTheDocument()
      await user.click(ficha(/^Gabi, fuera/))
      expect(ficha(/^Gabi, titular/)).toBeInTheDocument()
      expect(screen.getByText('6 de 5 titulares · 0 en banca')).toBeInTheDocument()
      await user.click(ficha(/^Ana, capitán, titular/))
      expect(ficha(/^Ana, capitán, en la banca/)).toBeInTheDocument()
      expect(screen.getByText('5 de 5 titulares · 1 en banca')).toBeInTheDocument()
    })

    it('sin disponibilidad del plantel: lo dice y no preelige a nadie (vista normal)', async () => {
      vi.mocked(getTeamAvailability).mockResolvedValue(NO_ANSWERS)
      const { user } = renderNew()
      await pastSlot(user)
      await heading('¿Quiénes van el domingo?')
      expect(screen.getByText(new RegExp(`^${NO_PRESELECTION_TEXT}`))).toBeInTheDocument()
      expect(screen.getByText('0 de 5 titulares · 0 en banca')).toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: /fuera de la convocatoria/ })).toHaveLength(7)
      // Sin convocados, seguir equivale a dejarla para después.
      await user.click(screen.getByRole('button', { name: CALLUP_NEXT_LABEL }))
      await heading('Tu desafío está listo')
      expect(planRow('Convocatoria')).toBe(PLAN_LATER_TEXT)
      await user.click(screen.getByRole('button', { name: SEND_LABEL }))
      await heading('Desafío enviado a Leones.')
      expect(saveCallup).not.toHaveBeenCalled()
    })

    it('equipo de una sola persona: no hay paso de convocatoria ni fila en el plan', async () => {
      vi.mocked(getTeam).mockResolvedValue(makeTeamDetail({ members: [captainMember] }))
      const { user } = renderNew()
      await pastSlot(user)
      await heading('Tu desafío está listo')
      expect(progress()).toBe(3)
      expect(planRow('Convocatoria')).toBeNull()
      expect(planRow('Reserva')).toBe(PLAN_BOOKING_TEXT)
      await user.click(screen.getByRole('button', { name: SEND_LABEL }))
      await heading('Desafío enviado a Leones.')
      expect(saveCallup).not.toHaveBeenCalled()
      expect(screen.queryByRole('link', { name: CALLUP_LINK_LABEL })).not.toBeInTheDocument()
    })

    it('"Atrás" desde la revisión vuelve a la convocatoria tal como quedó', async () => {
      const { user } = renderNew()
      await toCallup(user)
      await user.click(ficha(/^Fede, en la banca/))
      await user.click(screen.getByRole('button', { name: CALLUP_NEXT_LABEL }))
      await heading('Tu desafío está listo')
      await user.click(screen.getByRole('button', { name: 'Atrás' }))
      await heading('¿Quiénes van el martes?')
      expect(ficha(/^Fede, fuera de la convocatoria/)).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Atrás' }))
      await heading('¿Cuándo se juega?')
    })
  })

  describe('revisión con el plan del partido (SCRUM-238)', () => {
    it('plan con convocatoria, reserva, cuota entre los convocados y aviso; el CTA es "Enviar desafío"', async () => {
      const { user } = renderNew()
      await toReview(user)
      expect(planRow('Convocatoria')).toBe('5 titulares y 1 en banca')
      expect(planRow('Reserva')).toBe(PLAN_BOOKING_TEXT)
      // 20.000 × 1,5 = 30.000; entre 6 = $5.000.
      expect(planRow('Cuota')).toBe('$5.000 c/u entre los 6 convocados · $30.000 en total')
      expect(planRow('Aviso al equipo')).toBe('Les avisamos a los 6 cuando el rival acepte')
      expect(screen.getByText(PLAN_NOTE)).toBeInTheDocument()
      const send = screen.getByRole('button', { name: SEND_LABEL })
      expect(send).toHaveAttribute('type', 'submit')
      expect(send).toHaveClass('pzc-cta')
      expect(document.querySelectorAll('.pzc-cta')).toHaveLength(1)
    })

    it('envía el desafío con el mensaje y guarda la convocatoria del partido recién creado', async () => {
      const { user } = renderNew()
      await toReview(user)
      const box = screen.getByRole('textbox', { name: MESSAGE_LABEL })
      expect(box).toHaveAttribute('maxlength', '280')
      expect(screen.getByText('0 de 280')).toBeInTheDocument()
      await user.type(box, '  ¿Jugamos?  ')
      expect(screen.getByText('13 de 280')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: SEND_LABEL }))
      await heading('Desafío enviado a Leones.')
      expect(createMatch).toHaveBeenCalledWith(
        'at-1',
        expect.objectContaining({ proposerTeamId: 'team-1', rivalTeamId: 'team-2', venueId: 'v-1', message: '¿Jugamos?' }),
      )
      expect(saveCallup).toHaveBeenCalledWith(
        'at-1',
        'm-1',
        [
          { userId: 'usr-1', role: 'titular' },
          { userId: 'usr-2', role: 'titular' },
          { userId: 'usr-3', role: 'titular' },
          { userId: 'usr-4', role: 'titular' },
          { userId: 'usr-5', role: 'titular' },
          { userId: 'usr-6', role: 'banca' },
        ],
        'team-1',
      )
      expect(screen.getByText('Convocatoria guardada. Les avisamos a los 6 cuando Leones acepte.')).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: CALLUP_LINK_LABEL })).not.toBeInTheDocument()
    })

    it('sin mensaje, el desafío viaja sin ese campo', async () => {
      const { user } = renderNew()
      await toReview(user)
      await user.click(screen.getByRole('button', { name: SEND_LABEL }))
      await heading('Desafío enviado a Leones.')
      expect(vi.mocked(createMatch).mock.calls[0][1]).not.toHaveProperty('message')
    })

    it('si la convocatoria no se guarda, el desafío igual salió y se ofrece armarla en el partido', async () => {
      vi.mocked(saveCallup).mockRejectedValue(new ApiError('caído', 500))
      const { user } = renderNew()
      await toReview(user)
      await user.click(screen.getByRole('button', { name: SEND_LABEL }))
      await heading('Desafío enviado a Leones.')
      const alert = screen.getByRole('alert')
      expect(alert).toHaveTextContent(CALLUP_FAILED_TEXT)
      expect(within(alert).getByRole('link', { name: CALLUP_LINK_LABEL })).toHaveAttribute('href', '/partidos/m-1/convocatoria')
      expect(screen.queryByText(/^Convocatoria guardada/)).not.toBeInTheDocument()
    })

    it('"Convocar después": el plan lo dice, la cuota va entre los que pueden y no se guarda convocatoria', async () => {
      const { user } = renderNew()
      await toCallup(user)
      await user.click(screen.getByRole('button', { name: CALLUP_LATER_LABEL }))
      await heading('Tu desafío está listo')
      expect(planRow('Convocatoria')).toBe(PLAN_LATER_TEXT)
      expect(planRow('Cuota')).toBe('$5.000 c/u entre los 6 del martes · $30.000 en total')
      expect(planRow('Aviso al equipo')).toBeNull()
      await user.click(screen.getByRole('button', { name: SEND_LABEL }))
      await heading('Desafío enviado a Leones.')
      expect(saveCallup).not.toHaveBeenCalled()
      expect(screen.getByRole('link', { name: CALLUP_LINK_LABEL })).toHaveAttribute('href', '/partidos/m-1/convocatoria')
    })

    it('422 de moderación: el error va bajo el mensaje, con foco, y el borrador se conserva', async () => {
      vi.mocked(createMatch).mockRejectedValue(
        new ApiError('Ese mensaje no se puede enviar.', 422, [
          { field: 'message', code: 'OFFENSIVE_CONTENT', message: 'Ese mensaje no se puede enviar.' },
        ]),
      )
      const { user } = renderNew()
      await toReview(user)
      const box = screen.getByRole('textbox', { name: MESSAGE_LABEL })
      await user.type(box, 'algo feo')
      await user.click(screen.getByRole('button', { name: SEND_LABEL }))
      expect(await screen.findByText(MESSAGE_OFFENSIVE_ERROR)).toHaveAttribute('role', 'alert')
      const again = screen.getByRole('textbox', { name: MESSAGE_LABEL })
      expect(again).toHaveValue('algo feo')
      expect(again).toHaveAttribute('aria-invalid', 'true')
      await waitFor(() => expect(again).toHaveFocus())
      expect(saveCallup).not.toHaveBeenCalled()
      // Al corregirlo, el error se va.
      await user.type(again, '!')
      expect(screen.queryByText(MESSAGE_OFFENSIVE_ERROR)).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: SEND_LABEL })).toBeEnabled()
    })

    it('400 del mensaje: texto propio (no el técnico del backend) en la revisión', async () => {
      vi.mocked(createMatch).mockRejectedValue(
        new ApiError('Datos de partido inválidos', 400, [
          { field: 'message', message: 'message debe ser un texto de hasta 280 caracteres' },
        ]),
      )
      const { user } = renderNew()
      await toReview(user)
      await user.click(screen.getByRole('button', { name: SEND_LABEL }))
      expect(await screen.findByText(MESSAGE_LENGTH_ERROR)).toBeInTheDocument()
      expect(screen.queryByText(/message debe ser/)).not.toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1, name: 'Tu desafío está listo' })).toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('textbox', { name: MESSAGE_LABEL })).toHaveFocus())
    })
  })

  describe('"Enviado" de gestión con la secuencia del sello (SCRUM-239, SCRUM-214)', () => {
    const sentSection = () => document.querySelector('.pzg-sent') as HTMLElement

    it('revisión: bajo 1024 px va el cartel compacto, que deja el alto al plan y al mensaje', async () => {
      const { user } = renderNew()
      await toReview(user)
      expect(screen.getByTestId('cartel-mini')).toHaveTextContent('Los Pumas vs Leones')
      expect(document.querySelector('.pzl-cartel-box')).toHaveClass('pzl-cartel-desk')
    })

    it('escena con escudos, "vs" y sello, estado del desafío y salidas; los botones sirven desde el primer cuadro', async () => {
      const { user } = renderNew()
      await toReview(user)
      await user.click(screen.getByRole('button', { name: SEND_LABEL }))
      await heading('Desafío enviado a Leones.')
      expect(sentSection()).toHaveAttribute('data-motion', 'full')
      const scene = sentSection().querySelector('.pzg-sent__scene') as HTMLElement
      expect(scene).toHaveAttribute('aria-hidden', 'true')
      expect(scene.querySelector('.pzg-sent__crest--left')).toHaveTextContent('LP')
      expect(scene.querySelector('.pzg-sent__crest--right')).toHaveTextContent('LE')
      expect(scene.querySelector('.pzg-sent__stamp')).toHaveTextContent('Enviado')
      const steps = within(screen.getByRole('list', { name: SENT_STEPS_LABEL })).getAllByRole('listitem')
      expect(steps.map((item) => item.textContent)).toEqual([
        'Desafío enviado (listo)',
        'Esperando a Leones (ahora)',
        '¡Se juega! (falta)',
      ])
      expect(screen.getByRole('link', { name: MURO_LINK_LABEL })).toHaveAttribute('href', '/muro')
      // Un solo azul: "Ver mis desafíos". Nada de la escena tapa ni deshabilita las acciones.
      const primary = screen.getByRole('link', { name: 'Ver mis desafíos' })
      expect(primary).toHaveClass('pzc-cta')
      expect(document.querySelectorAll('.pzc-cta')).toHaveLength(1)
      expect(screen.getByRole('button', { name: 'Retirar desafío' })).toBeEnabled()
    })

    it('con "reducir movimiento": la misma pantalla, quieta', async () => {
      const original = window.matchMedia
      window.matchMedia = vi.fn((query: string) => ({
        matches: query.includes('reduce'),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }))
      try {
        const { user } = renderNew()
        await toReview(user)
        await user.click(screen.getByRole('button', { name: SEND_LABEL }))
        await heading('Desafío enviado a Leones.')
        expect(sentSection()).toHaveAttribute('data-motion', 'static')
        expect(sentSection().querySelector('.pzg-sent__stamp')).toHaveTextContent('Enviado')
        expect(screen.getByRole('list', { name: SENT_STEPS_LABEL })).toBeInTheDocument()
        expect(screen.getByText('Convocatoria guardada. Les avisamos a los 6 cuando Leones acepte.')).toBeInTheDocument()
      } finally {
        window.matchMedia = original
      }
    })

    it('al retirar el desafío se van el sello, el estado y la convocatoria: ya no está enviado', async () => {
      vi.mocked(cancelMatch).mockResolvedValue(undefined)
      const { user } = renderNew()
      await toReview(user)
      await user.click(screen.getByRole('button', { name: SEND_LABEL }))
      await user.click(await screen.findByRole('button', { name: 'Retirar desafío' }))
      const dialog = await screen.findByRole('dialog', { name: '¿Retirar este desafío?' })
      await user.click(within(dialog).getByRole('button', { name: 'Retirar desafío' }))
      await heading('Retiraste el desafío')
      expect(sentSection()).toHaveAttribute('data-motion', 'static')
      expect(document.querySelector('.pzg-sent__scene')).toBeNull()
      expect(screen.queryByRole('list', { name: SENT_STEPS_LABEL })).not.toBeInTheDocument()
      expect(screen.queryByText(/^Convocatoria guardada/)).not.toBeInTheDocument()
      expect(screen.queryByRole('link', { name: MURO_LINK_LABEL })).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Ver mis desafíos' })).toBeInTheDocument()
    })
  })
})
