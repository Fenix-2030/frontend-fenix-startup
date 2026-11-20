import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, RouterProvider, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../context/auth-context'
import { ToastProvider } from '../context/ToastProvider'
import { renderCartels } from '../features/cartel/renderCartel'
import { ResultadoConfirmado } from '../features/cierre/ResultadoConfirmado'
import { closureTeams } from '../features/cierre/cierre'
import { routes } from '../router'
import { ApiError, NETWORK_ERROR_MESSAGE } from '../services/api'
import { getHeadToHead, getMatch, putMatchResult } from '../services/matches'
import type { MatchClosure, MatchDetail, MatchViewer } from '../services/matches'
import { listTeams } from '../services/teams'
import { makeMatchDetail } from '../test/matches-fixtures'
import { teamSummary } from '../test/teams-fixtures'

vi.mock('../services/matches', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/matches')>()),
  listMatches: vi.fn(() => new Promise(() => {})),
  getMatch: vi.fn(),
  putMatchResult: vi.fn(),
  getHeadToHead: vi.fn(),
}))

// SCRUM-199: la revancha consulta qué equipos capitanea quien mira.
// "Pedir la revancha" abre /partidos/nuevo: sus otras lecturas del equipo quedan pendientes.
vi.mock('../services/teams', () => ({
  listTeams: vi.fn(),
  listRivals: vi.fn(() => new Promise(() => {})),
  getTeam: vi.fn(() => new Promise(() => {})),
}))

/** Ana capitanea los dos equipos del partido (por defecto en estas pruebas). */
const CAPTAIN_OF_BOTH = [
  { ...teamSummary, id: 'team-1', name: 'Halcones' },
  { ...teamSummary, id: 'team-2', name: 'Leones' },
]

// jsdom no tiene Canvas 2D: el cartel se genera con un doble (renderCartel.test cubre el dibujo).
vi.mock('../features/cartel/renderCartel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../features/cartel/renderCartel')>()),
  renderCartels: vi.fn(() => Promise.resolve({ post: new Blob(['post']), story: new Blob(['story']) })),
}))

const anaUser = { id: 'usr-1', email: 'ana@example.com', nombre: 'Ana', createdAt: '2026-10-20T00:00:00.000Z' }
/** Capitana del equipo que propuso (Halcones, local). */
const HOME_CAPTAIN: MatchViewer = { isOwner: true, myTeamSide: 'proponente', canAccept: false, canReject: false, canCancel: false }
/** Capitán del rival (Leones, visita). */
const AWAY_CAPTAIN: MatchViewer = { isOwner: false, myTeamSide: 'rival', canAccept: false, canReject: false, canCancel: false }

const closure = (over: Partial<MatchClosure> = {}): MatchClosure => ({
  status: 'PENDING',
  myReport: null,
  rivalReport: null,
  result: null,
  ...over,
})

function finished(over: Partial<MatchClosure> = {}, extra: Partial<MatchDetail> = {}): MatchDetail {
  return makeMatchDetail({
    status: 'confirmado',
    startAt: '2026-11-14T21:00:00.000Z',
    endAt: '2026-11-14T22:30:00.000Z',
    viewer: HOME_CAPTAIN,
    closure: closure(over),
    ...extra,
  })
}

const WAITING = { status: 'WAITING_RIVAL', myReport: { home: 3, away: 2, notPlayed: false } } as const
const DISPUTED = {
  status: 'DISPUTED',
  myReport: { home: 3, away: 2, notPlayed: false },
  rivalReport: { home: 2, away: 2, notPlayed: false },
} as const
const PLAYED = {
  status: 'PLAYED',
  myReport: { home: 3, away: 2, notPlayed: false },
  rivalReport: { home: 3, away: 2, notPlayed: false },
  result: { home: 3, away: 2 },
} as const

function renderClosure(id = 'm-1') {
  const router = createMemoryRouter(routes, { initialEntries: [`/partidos/${id}/resultado`] })
  const logout = vi.fn()
  const view = render(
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
  return { router, logout, user: userEvent.setup(), container: view.container }
}

const title = () => screen.getByRole('heading', { level: 1 })
/** Región `aria-live` de la página (la última: la vista confirmada tiene otra para el cartel). */
const live = () => Array.from(document.querySelectorAll('.pzr-wrap > p[aria-live="polite"]')).pop()

describe('/partidos/:matchId/resultado (cierre del partido, SCRUM-198)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getHeadToHead).mockResolvedValue({ teamAWins: 3, teamBWins: 1, draws: 0, played: 4 })
    vi.mocked(listTeams).mockResolvedValue(CAPTAIN_OF_BOTH)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  describe('AC-1 · Cargar el resultado', () => {
    it('un contador por equipo con − y + etiquetados, desde 0 – 0, en orden local – visita', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished())
      renderClosure()

      expect(await screen.findByRole('heading', { level: 1, name: '¿Cómo salió?' })).toBeInTheDocument()
      expect(screen.getByRole('main')).toHaveClass('pz-app', 'pzr')
      expect(screen.getByText('sábado 14 de noviembre · Cancha Ñuñoa')).toBeInTheDocument()
      const groups = screen.getAllByRole('group')
      expect(groups.map((group) => group.querySelector('legend')?.textContent)).toEqual(['Halcones', 'Leones'])
      expect(within(groups[0]).getByRole('status')).toHaveTextContent('0')
      expect(screen.getByRole('button', { name: 'Sumar un gol a Halcones' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Restar un gol a Leones' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Enviar resultado 0 – 0' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'El partido no se jugó' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Partidos/ })).toHaveAttribute('href', '/partidos')
      expect(getMatch).toHaveBeenCalledWith('at-1', 'm-1', expect.anything())
    })

    it('mínimo 0: "Restar" queda aria-disabled y no baja; el envío lleva el marcador elegido', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished())
      vi.mocked(putMatchResult).mockResolvedValue(closure(WAITING))
      const { user } = renderClosure()
      await screen.findByRole('heading', { level: 1, name: '¿Cómo salió?' })

      const minus = screen.getByRole('button', { name: 'Restar un gol a Halcones' })
      expect(minus).toHaveAttribute('aria-disabled', 'true')
      await user.click(minus)
      expect(screen.getByRole('button', { name: 'Enviar resultado 0 – 0' })).toBeInTheDocument()

      const plusHome = screen.getByRole('button', { name: 'Sumar un gol a Halcones' })
      await user.click(plusHome)
      await user.click(plusHome)
      await user.click(plusHome)
      expect(minus).not.toHaveAttribute('aria-disabled')
      await user.click(screen.getByRole('button', { name: 'Sumar un gol a Leones' }))
      await user.click(screen.getByRole('button', { name: 'Sumar un gol a Leones' }))
      await user.click(screen.getByRole('button', { name: 'Sumar un gol a Leones' }))
      await user.click(screen.getByRole('button', { name: 'Restar un gol a Leones' }))
      await user.click(screen.getByRole('button', { name: 'Enviar resultado 3 – 2' }))

      expect(putMatchResult).toHaveBeenCalledWith('at-1', 'm-1', { home: 3, away: 2, notPlayed: false })
      // Foco tras el paso (AC-6): título de la vista nueva, y anuncio con los nombres.
      await waitFor(() => expect(title()).toHaveTextContent('Resultado enviado'))
      expect(title()).toHaveFocus()
      expect(live()).toHaveTextContent('Resultado enviado: Halcones 3, Leones 2. Falta que el otro capitán lo confirme.')
    })

    it('máximo 99: al corregir un 99, "Sumar" queda aria-disabled y no sube', async () => {
      vi.mocked(getMatch).mockResolvedValue(
        finished({ status: 'WAITING_RIVAL', myReport: { home: 99, away: 0, notPlayed: false } }),
      )
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Corregir mi marcador' }))

      const plus = screen.getByRole('button', { name: 'Sumar un gol a Halcones' })
      expect(plus).toHaveAttribute('aria-disabled', 'true')
      await user.click(plus)
      expect(screen.getByRole('button', { name: 'Enviar resultado 99 – 0' })).toBeInTheDocument()
    })

    it('básquetbol: los botones hablan de puntos', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished({}, { sport: 'basquetbol' }))
      renderClosure()
      expect(await screen.findByRole('button', { name: 'Sumar un punto a Halcones' })).toBeInTheDocument()
    })

    it('"El partido no se jugó" pide confirmación y envía notPlayed', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished())
      vi.mocked(putMatchResult).mockResolvedValue(closure({ status: 'WAITING_RIVAL', myReport: { notPlayed: true } }))
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'El partido no se jugó' }))

      const dialog = screen.getByRole('dialog', { name: '¿El partido no se jugó?' })
      expect(document.querySelector('.pzr-wrap')).toHaveAttribute('inert')
      await user.click(within(dialog).getByRole('button', { name: 'Volver' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(document.querySelector('.pzr-wrap')).not.toHaveAttribute('inert')
      expect(putMatchResult).not.toHaveBeenCalled()

      await user.click(screen.getByRole('button', { name: 'El partido no se jugó' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'No se jugó' }))
      expect(putMatchResult).toHaveBeenCalledWith('at-1', 'm-1', { notPlayed: true })
      await waitFor(() => expect(title()).toHaveTextContent('Resultado enviado'))
      expect(screen.getByText('Tú avisaste que no se jugó')).toBeInTheDocument()
      expect(screen.getByText('El partido queda cerrado como no jugado')).toBeInTheDocument()
      expect(live()).toHaveTextContent('Resultado enviado: El partido no se jugó.')
    })

    it('WAITING_ME: avisa que el rival ya cargó, sin mostrar su marcador', async () => {
      vi.mocked(getMatch).mockResolvedValue(
        finished({ status: 'WAITING_ME', rivalReport: { home: 5, away: 4, notPlayed: false } }, { viewer: AWAY_CAPTAIN }),
      )
      renderClosure()
      expect(await screen.findByText(/Halcones ya cargó su marcador/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Enviar resultado 0 – 0' })).toBeInTheDocument()
      expect(screen.queryByText(/5 – 4/)).not.toBeInTheDocument()
    })

    it('si al enviar coinciden los dos, pasa directo al resultado confirmado', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished({ status: 'WAITING_ME', rivalReport: { home: 0, away: 0, notPlayed: false } }))
      vi.mocked(putMatchResult).mockResolvedValue(
        closure({ ...PLAYED, myReport: { home: 0, away: 0, notPlayed: false }, rivalReport: { home: 0, away: 0, notPlayed: false }, result: { home: 0, away: 0 } }),
      )
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Enviar resultado 0 – 0' }))
      await waitFor(() => expect(title()).toHaveTextContent('Empate'))
      expect(title()).toHaveFocus()
      expect(live()).toHaveTextContent('Resultado confirmado: Halcones 0, Leones 0.')
    })
  })

  describe('AC-2 · Esperando al rival', () => {
    it('mi marcador con los nombres, los 3 pasos y las acciones', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished(WAITING))
      renderClosure()

      expect(await screen.findByRole('heading', { level: 1, name: 'Resultado enviado' })).toBeInTheDocument()
      expect(screen.getByText('Tú cargaste: Halcones 3, Leones 2.')).toBeInTheDocument()
      expect(screen.getByText('Esperando a Leones')).toBeInTheDocument()
      const steps = within(screen.getByRole('list')).getAllByRole('listitem')
      expect(steps).toHaveLength(3)
      expect(steps[0]).toHaveTextContent('Tú cargaste 3 – 2')
      expect(steps[0]).toHaveAttribute('data-done', 'true')
      expect(steps[1]).toHaveTextContent('Falta que el capitán de Leones lo confirme')
      expect(steps[2]).toHaveTextContent('Sale el cartel con el resultado y la revancha')
      expect(screen.getByRole('button', { name: 'Avisarle por WhatsApp' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Corregir mi marcador' })).toBeInTheDocument()
    })

    it('"Avisarle por WhatsApp": Web Share con texto prearmado y enlace al cierre del partido', async () => {
      const share = vi.fn().mockResolvedValue(undefined)
      vi.stubGlobal('navigator', { ...navigator, share })
      vi.mocked(getMatch).mockResolvedValue(finished(WAITING))
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Avisarle por WhatsApp' }))

      expect(share).toHaveBeenCalledWith({
        text: 'Hola, ya cargué en Fénix el resultado Halcones 3, Leones 2. Falta que cargues el tuyo para confirmarlo:',
        url: `${window.location.origin}/partidos/m-1/resultado`,
      })
      await waitFor(() => expect(live()).toHaveTextContent('Aviso compartido.'))
    })

    it('sin Web Share abre wa.me con el mismo texto y enlace; cerrar el menú se anuncia', async () => {
      const opened = vi.spyOn(window, 'open').mockReturnValue(null)
      vi.stubGlobal('navigator', { userAgent: 'test' })
      vi.mocked(getMatch).mockResolvedValue(finished(WAITING))
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Avisarle por WhatsApp' }))

      await waitFor(() => expect(opened).toHaveBeenCalledTimes(1))
      const href = String(opened.mock.calls[0][0])
      expect(href.startsWith('https://wa.me/?text=')).toBe(true)
      expect(decodeURIComponent(href)).toContain('Halcones 3, Leones 2')
      expect(decodeURIComponent(href)).toContain('/partidos/m-1/resultado')
      await waitFor(() => expect(live()).toHaveTextContent('Abrimos WhatsApp con el mensaje listo.'))

      vi.stubGlobal('navigator', { share: vi.fn().mockRejectedValue(new DOMException('x', 'AbortError')) })
      await user.click(screen.getByRole('button', { name: 'Avisarle por WhatsApp' }))
      await waitFor(() => expect(live()).toHaveTextContent('No se envió el aviso.'))
    })

    it('"Corregir mi marcador": parte de lo enviado, se puede volver sin cambiar y reenviar', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished(WAITING))
      vi.mocked(putMatchResult).mockResolvedValue(closure({ status: 'WAITING_RIVAL', myReport: { home: 4, away: 2, notPlayed: false } }))
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Corregir mi marcador' }))

      expect(title()).toHaveTextContent('Corrige tu marcador')
      expect(title()).toHaveFocus()
      expect(screen.getByRole('button', { name: 'Enviar resultado 3 – 2' })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Volver sin cambiar' }))
      expect(title()).toHaveTextContent('Resultado enviado')
      expect(title()).toHaveFocus()
      expect(putMatchResult).not.toHaveBeenCalled()

      await user.click(screen.getByRole('button', { name: 'Corregir mi marcador' }))
      await user.click(screen.getByRole('button', { name: 'Sumar un gol a Halcones' }))
      await user.click(screen.getByRole('button', { name: 'Enviar resultado 4 – 2' }))
      expect(putMatchResult).toHaveBeenCalledWith('at-1', 'm-1', { home: 4, away: 2, notPlayed: false })
      await waitFor(() => expect(screen.getByText('Tú cargaste 4 – 2')).toBeInTheDocument())
    })
  })

  describe('AC-3 · Resultado confirmado', () => {
    it('cartel con sello, marcador con nombres, cara a cara, revancha, compartir y "Publicar en el muro"', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished(PLAYED))
      renderClosure()

      expect(await screen.findByRole('heading', { level: 1, name: 'Ganó Halcones' })).toBeInTheDocument()
      const cartel = screen.getByRole('figure')
      expect(within(cartel).getByText('Confirmado')).toBeInTheDocument()
      expect(within(cartel).getByText('Amistoso · sábado 14 de noviembre')).toBeInTheDocument()
      expect(within(cartel).getByText('Halcones 3, Leones 2. Resultado confirmado por ambos capitanes.')).toBeInTheDocument()
      expect(within(cartel).getByText('Cancha Ñuñoa')).toBeInTheDocument()
      expect(within(cartel).getByText('Santiago · Fútbol')).toBeInTheDocument()

      expect(getHeadToHead).toHaveBeenCalledWith('at-1', 'team-1', 'team-2', expect.anything())
      expect(await screen.findByText('Halcones 3 · Leones 1')).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 2, name: 'Cara a cara' })).toBeInTheDocument()

      // Revancha: lanzar desafío con mi equipo, la misma cancha y (por state) el rival.
      expect(await screen.findByRole('link', { name: 'Pedir la revancha' })).toHaveAttribute(
        'href',
        '/partidos/nuevo?teamId=team-1&venueId=v-1',
      )
      // El generador de SCRUM-81 recibe los datos del partido más el marcador.
      await waitFor(() =>
        expect(renderCartels).toHaveBeenCalledWith(
          expect.objectContaining({
            proponente: { name: 'Halcones', logoUrl: null },
            rival: { name: 'Leones', logoUrl: null },
            result: { proponente: 3, rival: 2 },
          }),
          expect.anything(),
        ),
      )
      // jsdom no comparte archivos: el botón ofrece descargar.
      expect(await screen.findByRole('button', { name: 'Descargar cartel' })).toBeInTheDocument()
      // SCRUM-199: abre el muro con este resultado adjunto.
      expect(screen.getByRole('link', { name: 'Publicar en el muro' })).toHaveAttribute('href', '/muro?resultado=m-1')
    })

    it('"Pedir la revancha" abre el flujo de lanzar desafío con el rival en el state', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished(PLAYED, { viewer: AWAY_CAPTAIN }))
      const { user, router } = renderClosure()
      const link = await screen.findByRole('link', { name: 'Pedir la revancha' })
      // Quien mira es del rival: desafía con Leones a Halcones.
      expect(link).toHaveAttribute('href', '/partidos/nuevo?teamId=team-2&venueId=v-1')
      await user.click(link)
      expect(router.state.location.pathname).toBe('/partidos/nuevo')
      expect(router.state.location.state).toEqual({
        rival: { id: 'team-1', name: 'Halcones', sport: 'futbol', logoUrl: null },
        rematchFrom: { teamId: 'team-2', teamName: 'Leones' },
      })
    })

    it('SCRUM-199 · si no capitaneo mi equipo de ese partido, no hay revancha y se explica', async () => {
      // Ana capitanea otro equipo, pero en Halcones es jugadora.
      vi.mocked(listTeams).mockResolvedValue([
        { ...teamSummary, id: 'team-1', name: 'Halcones', myRole: 'jugador' },
        { ...teamSummary, id: 'team-9', name: 'Otro equipo' },
      ])
      vi.mocked(getMatch).mockResolvedValue(finished(PLAYED))
      renderClosure()
      expect(
        await screen.findByText('La revancha se pide desde Halcones y solo su capitán puede lanzarla.'),
      ).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Pedir la revancha' })).not.toBeInTheDocument()
      // Tampoco "Publicar en el muro": el backend respondería 403 NOT_MATCH_CAPTAIN.
      expect(screen.queryByRole('link', { name: 'Publicar en el muro' })).not.toBeInTheDocument()
    })

    it('SCRUM-199 · capitán del rival (no de mi lado): puede publicar en el muro', async () => {
      vi.mocked(listTeams).mockResolvedValue([
        { ...teamSummary, id: 'team-1', name: 'Halcones', myRole: 'jugador' },
        { ...teamSummary, id: 'team-2', name: 'Leones' },
      ])
      vi.mocked(getMatch).mockResolvedValue(finished(PLAYED))
      renderClosure()
      expect(await screen.findByRole('link', { name: 'Publicar en el muro' })).toHaveAttribute('href', '/muro?resultado=m-1')
    })

    it('SCRUM-199 · si no se pudo saber quién capitanea, se ofrece igual (/partidos/nuevo vuelve a comprobarlo)', async () => {
      vi.mocked(listTeams).mockRejectedValue(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
      vi.mocked(getMatch).mockResolvedValue(finished(PLAYED))
      renderClosure()
      expect(await screen.findByRole('link', { name: 'Pedir la revancha' })).toHaveAttribute(
        'href',
        '/partidos/nuevo?teamId=team-1&venueId=v-1',
      )
      expect(screen.getByRole('link', { name: 'Publicar en el muro' })).toBeInTheDocument()
    })

    it('"Compartir cartel": con Web Share de archivos abre el menú nativo y lo anuncia', async () => {
      const share = vi.fn().mockResolvedValue(undefined)
      vi.stubGlobal('navigator', { canShare: () => true, share })
      vi.mocked(getMatch).mockResolvedValue(finished(PLAYED))
      const { user } = renderClosure()

      await user.click(await screen.findByRole('button', { name: 'Compartir cartel' }))
      await waitFor(() => expect(share).toHaveBeenCalledTimes(1))
      const payload = share.mock.calls[0][0] as { files: File[]; title: string; text: string }
      expect(payload.files[0].name).toBe('cartel-fenix-1080x1350.png')
      expect(payload.title).toBe('Halcones 3 – 2 Leones')
      expect(payload.text).toContain('Resultado confirmado: Halcones 3 – 2 Leones.')
      expect(payload.text).not.toContain('/partidos/')
      expect(await screen.findByText('Cartel compartido.')).toBeInTheDocument()
    })

    it('sin Web Share descarga el PNG; si compartir lanza, se avisa', async () => {
      const createObjectURL = vi.fn(() => 'blob:x')
      vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }))
      vi.mocked(getMatch).mockResolvedValue(finished(PLAYED))
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Descargar cartel' }))
      expect(await screen.findByText('Cartel descargado.')).toBeInTheDocument()

      createObjectURL.mockImplementation(() => {
        throw new Error('sin memoria')
      })
      await user.click(screen.getByRole('button', { name: 'Descargar cartel' }))
      expect(await screen.findByText('No pudimos compartir el cartel. Intenta de nuevo.')).toBeInTheDocument()
    })

    it('cerrar el menú de compartir se anuncia sin error', async () => {
      const share = vi.fn().mockRejectedValue(new DOMException('x', 'AbortError'))
      vi.stubGlobal('navigator', { canShare: () => true, share })
      vi.mocked(getMatch).mockResolvedValue(finished(PLAYED))
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Compartir cartel' }))
      expect(await screen.findByText('No se compartió el cartel.')).toBeInTheDocument()
    })

    it('mientras el cartel se prepara el botón no actúa; si falla, se puede reintentar', async () => {
      let rejectFirst: (reason: unknown) => void = () => undefined
      vi.mocked(renderCartels).mockImplementationOnce(() => new Promise((_, reject) => (rejectFirst = reject)))
      vi.mocked(getMatch).mockResolvedValue(finished(PLAYED))
      const { user } = renderClosure()

      const preparing = await screen.findByRole('button', { name: 'Preparando el cartel…' })
      expect(preparing).toHaveAttribute('aria-disabled', 'true')
      await user.click(preparing)
      rejectFirst(new Error('canvas'))
      expect(await screen.findByText('No pudimos crear el cartel para compartir.')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Reintentar el cartel' }))
      expect(await screen.findByRole('button', { name: 'Descargar cartel' })).toBeInTheDocument()
      expect(renderCartels).toHaveBeenCalledTimes(2)
    })

    it('gana la visita o empatan: titular acorde; cara a cara con error no rompe la pantalla', async () => {
      vi.mocked(getHeadToHead).mockRejectedValue(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
      vi.mocked(getMatch).mockResolvedValue(finished({ ...PLAYED, result: { home: 1, away: 4 } }))
      renderClosure()
      expect(await screen.findByRole('heading', { level: 1, name: 'Ganó Leones' })).toBeInTheDocument()
      expect(await screen.findByText('No pudimos cargar el historial')).toBeInTheDocument()
      expect(await screen.findByRole('link', { name: 'Pedir la revancha' })).toBeInTheDocument()
    })

    it('cara a cara: 401 cierra la sesión', async () => {
      vi.mocked(getHeadToHead).mockRejectedValue(new ApiError('No autorizado', 401))
      vi.mocked(getMatch).mockResolvedValue(finished(PLAYED))
      const { logout } = renderClosure()
      await waitFor(() => expect(logout).toHaveBeenCalled())
    })

    it('"Publicar en el muro" con la bandera encendida; sin revancha y con nota, se explica (SCRUM-199)', () => {
      const teams = closureTeams(finished(PLAYED))!
      const cartel = { status: 'ready', shareable: false, busy: false, announcement: '', share: vi.fn(), retry: vi.fn() } as const
      render(
        <MemoryRouter>
          <ResultadoConfirmado
            matchId="m-1"
            teams={teams}
            result={{ home: 2, away: 2 }}
            eyebrow="Amistoso"
            venue="Cancha Ñuñoa"
            venueSub="Ñuñoa · Fútbol"
            headToHead={{ status: 'loading' }}
            cartel={cartel}
            rematch={null}
            titleRef={{ current: null }}
            canPublish
          />
        </MemoryRouter>,
      )
      expect(screen.getByRole('heading', { level: 1, name: 'Empate' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Publicar en el muro' })).toHaveAttribute('href', '/muro?resultado=m-1')
      expect(screen.getByText('Cargando historial…')).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Pedir la revancha' })).not.toBeInTheDocument()
    })
  })

  describe('AC-4 · Marcadores distintos', () => {
    it('compara los dos reportes con los nombres de los equipos', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished(DISPUTED))
      renderClosure()

      expect(await screen.findByRole('heading', { level: 1, name: 'Los marcadores no coinciden' })).toBeInTheDocument()
      const region = screen.getByRole('region', { name: 'Marcadores cargados' })
      expect(within(region).getByRole('heading', { level: 2, name: 'Tú cargaste' })).toBeInTheDocument()
      expect(within(region).getByRole('heading', { level: 2, name: 'El rival cargó' })).toBeInTheDocument()
      expect(within(region).getByText('Halcones 3, Leones 2')).toBeInTheDocument()
      expect(within(region).getByText('Halcones 2, Leones 2')).toBeInTheDocument()
      expect(within(region).getAllByText('Halcones – Leones')).toHaveLength(2)
      expect(screen.getByText(/no cuenta para el historial/)).toBeInTheDocument()
    })

    it('"Aceptar N – M" envía el marcador del rival como propio', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished(DISPUTED))
      vi.mocked(putMatchResult).mockResolvedValue(
        closure({ ...PLAYED, myReport: DISPUTED.rivalReport, rivalReport: DISPUTED.rivalReport, result: { home: 2, away: 2 } }),
      )
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Aceptar 2 – 2' }))

      expect(putMatchResult).toHaveBeenCalledWith('at-1', 'm-1', { home: 2, away: 2, notPlayed: false })
      await waitFor(() => expect(title()).toHaveTextContent('Empate'))
      expect(title()).toHaveFocus()
    })

    it('el rival dijo que no se jugó: se puede aceptar eso y el partido queda como no jugado', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished({ ...DISPUTED, rivalReport: { notPlayed: true } }))
      vi.mocked(putMatchResult).mockResolvedValue(
        closure({ status: 'NOT_PLAYED', myReport: { notPlayed: true }, rivalReport: { notPlayed: true } }),
      )
      const { user } = renderClosure()
      expect(await screen.findByText('El partido no se jugó')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Aceptar que no se jugó' }))

      expect(putMatchResult).toHaveBeenCalledWith('at-1', 'm-1', { notPlayed: true })
      await waitFor(() => expect(title()).toHaveTextContent('El partido no se jugó'))
      expect(live()).toHaveTextContent('El partido quedó cerrado como no jugado.')
      expect(await screen.findByRole('link', { name: 'Proponer otra fecha' })).toHaveAttribute('href', '/partidos/nuevo?teamId=team-1&venueId=v-1')
    })

    it('"Corregir mi marcador" abre el contador con lo mío; si sigue distinto, vuelve a la disputa', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished(DISPUTED))
      vi.mocked(putMatchResult).mockResolvedValue(closure({ ...DISPUTED, myReport: { home: 3, away: 3, notPlayed: false } }))
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Corregir mi marcador' }))
      await user.click(screen.getByRole('button', { name: 'Sumar un gol a Leones' }))
      await user.click(screen.getByRole('button', { name: 'Enviar resultado 3 – 3' }))

      await waitFor(() => expect(title()).toHaveTextContent('Los marcadores no coinciden'))
      expect(screen.getByText('Halcones 3, Leones 3')).toBeInTheDocument()
      expect(live()).toHaveTextContent('Los marcadores no coinciden. El partido queda en disputa.')
    })

    it('"Hablar con el capitán de …" comparte un mensaje con los dos marcadores y el enlace', async () => {
      const share = vi.fn().mockResolvedValue(undefined)
      vi.stubGlobal('navigator', { share })
      vi.mocked(getMatch).mockResolvedValue(finished(DISPUTED))
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Hablar con el capitán de Leones' }))

      expect(share).toHaveBeenCalledWith({
        text: 'Hola, en Fénix cargamos marcadores distintos para Halcones vs Leones. Yo puse: Halcones 3, Leones 2. Tú pusiste: Halcones 2, Leones 2. ¿Lo revisamos?',
        url: `${window.location.origin}/partidos/m-1/resultado`,
      })
    })
  })

  describe('`closure` ausente o null: la app no se rompe ni muestra el cierre', () => {
    it.each([
      ['ausente (API previa a SCRUM-197)', undefined],
      ['null (sin confirmar o sin terminar)', null],
    ])('%s', async (_name, value) => {
      const match = makeMatchDetail({ status: 'confirmado', viewer: HOME_CAPTAIN })
      if (value === null) match.closure = null
      vi.mocked(getMatch).mockResolvedValue(match)
      renderClosure()

      expect(await screen.findByRole('heading', { level: 1, name: 'Todavía no hay resultado que cargar' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Ver el partido' })).toHaveAttribute('href', '/partidos/m-1')
      expect(screen.queryByRole('button', { name: /Enviar resultado/ })).not.toBeInTheDocument()
      expect(getHeadToHead).not.toHaveBeenCalled()
      expect(renderCartels).not.toHaveBeenCalled()
    })

    it('NOT_PLAYED de quien no es de ningún equipo: sin "Proponer otra fecha"', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished({ status: 'NOT_PLAYED' }, { viewer: { ...HOME_CAPTAIN, myTeamSide: null } }))
      renderClosure()
      expect(await screen.findByRole('heading', { level: 1, name: 'El partido no se jugó' })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: 'Proponer otra fecha' })).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Ver mis desafíos' })).toHaveAttribute('href', '/partidos')
    })
  })

  describe('AC-6 · carga y errores', () => {
    it('carga: esqueleto con estado accesible', () => {
      vi.mocked(getMatch).mockReturnValue(new Promise(() => {}))
      renderClosure()
      expect(screen.getByRole('status', { name: 'Cargando partido' })).toBeInTheDocument()
    })

    it('404: no encontrado con salida a la bandeja', async () => {
      vi.mocked(getMatch).mockRejectedValue(new ApiError('No existe', 404))
      renderClosure()
      expect(await screen.findByRole('heading', { level: 1, name: 'No encontramos este partido' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Ver mis desafíos' })).toHaveAttribute('href', '/partidos')
    })

    it('error de red al cargar: mensaje y "Reintentar" vuelve a pedir el partido', async () => {
      vi.mocked(getMatch).mockRejectedValueOnce(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
      vi.mocked(getMatch).mockResolvedValueOnce(finished())
      const { user } = renderClosure()

      expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE)
      await user.click(screen.getByRole('button', { name: 'Reintentar' }))
      expect(await screen.findByRole('heading', { level: 1, name: '¿Cómo salió?' })).toBeInTheDocument()
      expect(getMatch).toHaveBeenCalledTimes(2)
    })

    it('401 al cargar cierra la sesión', async () => {
      vi.mocked(getMatch).mockRejectedValue(new ApiError('No autorizado', 401))
      const { logout } = renderClosure()
      await waitFor(() => expect(logout).toHaveBeenCalled())
    })

    it('error de red al enviar: aviso, el marcador se conserva y se puede reintentar', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished())
      vi.mocked(putMatchResult).mockRejectedValueOnce(new ApiError(NETWORK_ERROR_MESSAGE, 0, [], 'network'))
      vi.mocked(putMatchResult).mockResolvedValueOnce(closure({ status: 'WAITING_RIVAL', myReport: { home: 1, away: 0, notPlayed: false } }))
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Sumar un gol a Halcones' }))
      await user.click(screen.getByRole('button', { name: 'Enviar resultado 1 – 0' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE)
      expect(getMatch).toHaveBeenCalledTimes(1)
      await user.click(screen.getByRole('button', { name: 'Enviar resultado 1 – 0' }))
      await waitFor(() => expect(title()).toHaveTextContent('Resultado enviado'))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it.each([
      ['MATCH_NOT_FINISHED', 'El partido todavía no termina. Podrás cargar el resultado cuando pase la hora de término.'],
      ['MATCH_NOT_CONFIRMED', 'Este partido no está confirmado, así que no tiene resultado que cargar.'],
      ['MATCH_ALREADY_CLOSED', 'Este partido ya está cerrado y su resultado no se puede cambiar.'],
    ])('409 %s: mensaje claro y relectura del partido', async (code, message) => {
      vi.mocked(getMatch).mockResolvedValueOnce(finished())
      vi.mocked(getMatch).mockResolvedValueOnce(finished(PLAYED))
      vi.mocked(putMatchResult).mockRejectedValue(new ApiError('Conflict', 409, [], 'http', code))
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Enviar resultado 0 – 0' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(message)
      await waitFor(() => expect(getMatch).toHaveBeenCalledTimes(2))
      // El estado real (ya cerrado) reemplaza al formulario.
      expect(await screen.findByRole('heading', { level: 1, name: 'Ganó Halcones' })).toBeInTheDocument()
    })

    it('SCRUM-199 · 403 SAME_REPORTER: mensaje propio (ya cargó por el otro equipo), no "Solo los capitanes"', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished())
      vi.mocked(putMatchResult).mockRejectedValueOnce(
        new ApiError('Forbidden', 403, [{ field: 'result', message: 'x', code: 'SAME_REPORTER' }], 'http', 'SAME_REPORTER'),
      )
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Enviar resultado 0 – 0' }))
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Ya cargaste el resultado por el otro equipo. Falta que lo confirme otro capitán.')
      expect(alert).not.toHaveTextContent('Solo los capitanes')
    })

    it('403 (no es capitán): aviso sin relectura; 404 al enviar: no encontrado', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished())
      vi.mocked(putMatchResult).mockRejectedValueOnce(new ApiError('Forbidden', 403))
      vi.mocked(putMatchResult).mockRejectedValueOnce(new ApiError('No existe', 404))
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Enviar resultado 0 – 0' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Solo los capitanes de los dos equipos pueden cargar el resultado.')
      expect(getMatch).toHaveBeenCalledTimes(1)

      await user.click(screen.getByRole('button', { name: 'Enviar resultado 0 – 0' }))
      expect(await screen.findByRole('heading', { level: 1, name: 'No encontramos este partido' })).toBeInTheDocument()
    })

    it('401 al enviar cierra la sesión', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished())
      vi.mocked(putMatchResult).mockRejectedValue(new ApiError('No autorizado', 401))
      const { user, logout } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Enviar resultado 0 – 0' }))
      await waitFor(() => expect(logout).toHaveBeenCalled())
    })

    it('mientras viaja el envío los botones quedan aria-disabled y no se duplica el PUT', async () => {
      let resolvePut: (value: MatchClosure) => void = () => undefined
      vi.mocked(getMatch).mockResolvedValue(finished())
      vi.mocked(putMatchResult).mockImplementation(() => new Promise((resolve) => (resolvePut = resolve)))
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Enviar resultado 0 – 0' }))

      const sending = await screen.findByRole('button', { name: 'Enviando…' })
      expect(sending).toHaveAttribute('aria-disabled', 'true')
      await user.click(sending)
      await user.click(screen.getByRole('button', { name: 'Sumar un gol a Halcones' }))
      await user.click(screen.getByRole('button', { name: 'El partido no se jugó' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(putMatchResult).toHaveBeenCalledTimes(1)
      resolvePut(closure(WAITING))
      await waitFor(() => expect(title()).toHaveTextContent('Resultado enviado'))
    })

    it('respuesta del PUT sin un cierre legible: se relee el partido', async () => {
      vi.mocked(getMatch).mockResolvedValueOnce(finished())
      vi.mocked(getMatch).mockResolvedValueOnce(finished(WAITING))
      vi.mocked(putMatchResult).mockResolvedValue(undefined as never)
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Enviar resultado 0 – 0' }))
      expect(await screen.findByRole('heading', { level: 1, name: 'Resultado enviado' })).toBeInTheDocument()
      expect(getMatch).toHaveBeenCalledTimes(2)
    })

    it('en la disputa, mientras viaja "Aceptar" no se puede corregir ni reenviar', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished(DISPUTED))
      vi.mocked(putMatchResult).mockImplementation(() => new Promise(() => {}))
      const { user } = renderClosure()
      await user.click(await screen.findByRole('button', { name: 'Aceptar 2 – 2' }))
      await user.click(await screen.findByRole('button', { name: 'Enviando…' }))
      await user.click(screen.getByRole('button', { name: 'Corregir mi marcador' }))
      expect(title()).toHaveTextContent('Los marcadores no coinciden')
      expect(putMatchResult).toHaveBeenCalledTimes(1)
    })
  })

  describe('SCRUM-229 · acceso a "¿Quiénes llegaron?" (AC6)', () => {
    const attendanceLink = () => screen.queryByRole('link', { name: '¿Quiénes llegaron? Ver asistencia' })

    it.each([
      ['WAITING_RIVAL', WAITING, 'Resultado enviado'],
      ['DISPUTED', DISPUTED, 'Los marcadores no coinciden'],
      ['PLAYED', PLAYED, 'Ganó Halcones'],
    ] as const)('%s: tras cargar o confirmar el resultado aparece el enlace', async (_status, over, heading) => {
      vi.mocked(getMatch).mockResolvedValue(finished(over))
      renderClosure()
      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
      expect(attendanceLink()).toHaveAttribute('href', '/partidos/m-1/asistencia')
    })

    it('antes de cargar el resultado y al corregirlo no se muestra', async () => {
      vi.mocked(getMatch).mockResolvedValue(finished(WAITING))
      const { user } = renderClosure()
      await screen.findByRole('heading', { level: 1, name: 'Resultado enviado' })
      await user.click(screen.getByRole('button', { name: /Corregir/ }))
      expect(attendanceLink()).not.toBeInTheDocument()
    })

    it.each([
      ['PENDING', {}, '¿Cómo salió?'],
      ['NOT_PLAYED', { status: 'NOT_PLAYED', myReport: { notPlayed: true }, rivalReport: { notPlayed: true } }, 'El partido no se jugó'],
    ] as const)('%s: sin enlace', async (_status, over, heading) => {
      vi.mocked(getMatch).mockResolvedValue(finished(over))
      renderClosure()
      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
      expect(attendanceLink()).not.toBeInTheDocument()
    })
  })
})
