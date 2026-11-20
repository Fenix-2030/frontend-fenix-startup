import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { TeamSummary } from '../../services/teams'
import { NO_ANSWERS, makeTeamAvailability } from '../../test/availability-fixtures'
import { teamSummary } from '../../test/teams-fixtures'
import {
  AVAILABILITY_ERROR,
  NO_ANSWERS_TEXT,
  NO_FORMAT_TEXT,
  NO_RESULTS_LABEL,
  PANEL_EYEBROW,
  PanelCapitan,
  RECEIVED_ERROR,
  RECEIVED_PATH,
  RECEIVED_TITLE,
  WEEK_TITLE,
} from './PanelCapitan'
import type { PanelData } from './usePanelCapitan'

/** Viernes 20-11-2026, 12:00 en Chile: la semana del panel parte el sábado 21. */
const NOW = Date.parse('2026-11-20T15:00:00.000Z')

const f7: TeamSummary = { ...teamSummary, name: 'Equipo 2', format: 'f7' }

const LOADING: PanelData = {
  availability: { status: 'loading' },
  received: { status: 'loading' },
  sincePlayed: { status: 'loading' },
}

function ready(overrides: Partial<PanelData> = {}): PanelData {
  return {
    availability: {
      status: 'ready',
      value: makeTeamAvailability({ '6-noche': 9, '7-tarde': 7, '2-noche': 4 }, { membersTotal: 12, membersAnswered: 10 }),
    },
    received: { status: 'ready', value: { total: 2, names: ['Atlético Dávila', 'Villa Sur FC'] } },
    sincePlayed: { status: 'ready', value: 18 },
    ...overrides,
  }
}

function renderPanel(props: Partial<Parameters<typeof PanelCapitan>[0]> = {}) {
  return render(
    <MemoryRouter>
      <PanelCapitan team={f7} data={ready()} hasNextMatch={false} now={NOW} {...props} />
    </MemoryRouter>,
  )
}

describe('PanelCapitan (SCRUM-234)', () => {
  it('con datos: título, tres cifras, barras de la semana, frase del formato y recibidos', () => {
    renderPanel()
    const panel = screen.getByRole('region', { name: 'Tienes gente para jugar. Falta el rival.' })
    expect(within(panel).getByText(`${PANEL_EYEBROW} · Equipo 2`)).toBeInTheDocument()

    const stats = within(panel).getAllByRole('listitem').filter((item) => item.classList.contains('pzp-stat'))
    expect(stats.map((item) => item.textContent)).toEqual([
      '9/12disponibles el sábado',
      '2desafíos por responder',
      '18 díassin jugar',
    ])

    const week = within(panel).getByRole('region', { name: WEEK_TITLE })
    const bars = within(week).getByRole('list', { name: 'Jugadores disponibles por día' })
    const items = within(bars).getAllByRole('listitem')
    expect(items).toHaveLength(7)
    expect(items[0]).toHaveTextContent('sábado: 9 de 12')
    expect(items.map((item) => item.dataset.tone)).toEqual([
      'mejor',
      'alcanza',
      'falta',
      'falta',
      'falta',
      'falta',
      'falta',
    ])
    expect(within(week).getByText('Para fútbol 7 necesitas 7. El sábado te sobran 2 para la banca.')).toBeInTheDocument()

    const received = within(panel).getByRole('link', { name: /Desafíos recibidos/ })
    expect(received).toHaveAttribute('href', RECEIVED_PATH)
    expect(received).toHaveTextContent('Atlético Dávila y Villa Sur FC esperan tu respuesta')
  })

  it('solo muestra cuántos pueden, nunca quiénes', () => {
    const availability = makeTeamAvailability({ '6-noche': 2 })
    availability.slots = availability.slots.map((cell) =>
      cell.day === 6 && cell.slot === 'noche'
        ? { ...cell, members: [{ userId: 'u-9', name: 'Camila Rojas' }] }
        : cell,
    )
    renderPanel({ data: ready({ availability: { status: 'ready', value: availability } }) })
    expect(screen.queryByText(/Camila/)).not.toBeInTheDocument()
  })

  it('con partido agendado cambia el título', () => {
    renderPanel({ hasNextMatch: true })
    expect(screen.getByRole('heading', { level: 2, name: 'Partido agendado. Que no falte nadie.' })).toBeInTheDocument()
  })

  it('si no alcanza para el formato lo dice con la cifra real', () => {
    renderPanel({
      data: ready({
        availability: { status: 'ready', value: makeTeamAvailability({ '6-noche': 5 }, { membersAnswered: 6 }) },
      }),
    })
    expect(screen.getByRole('heading', { level: 2, name: 'Todavía no alcanza. Faltan 2 para el sábado.' })).toBeInTheDocument()
    expect(screen.getByText('Para fútbol 7 necesitas 7. El sábado te faltan 2.')).toBeInTheDocument()
  })

  it('nadie marcó sus días: no hay barras, se pide marcarlos', () => {
    renderPanel({ data: ready({ availability: { status: 'ready', value: NO_ANSWERS } }) })
    expect(screen.getByRole('heading', { level: 2, name: 'Arma el partido con datos. Falta que marquen sus días.' })).toBeInTheDocument()
    expect(screen.getByText(NO_ANSWERS_TEXT)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Marcar mis días' })).toHaveAttribute('href', '/disponibilidad')
    expect(screen.getByText('marcaron sus días').closest('li')).toHaveTextContent('0/12')
    expect(screen.queryByRole('list', { name: 'Jugadores disponibles por día' })).not.toBeInTheDocument()
  })

  it('marcaron, pero nadie puede esta semana', () => {
    renderPanel({
      data: ready({ availability: { status: 'ready', value: makeTeamAvailability({}, { membersAnswered: 4 }) } }),
    })
    expect(screen.getByText('disponibles esta semana').closest('li')).toHaveTextContent('0/12')
    expect(screen.getByText('Esta semana nadie marcó un día en que pueda.')).toBeInTheDocument()
  })

  it('equipo de fútbol sin formato: no afirma si alcanza y ofrece definirlo', () => {
    renderPanel({ team: { ...teamSummary, format: null } })
    expect(screen.getByText(NO_FORMAT_TEXT, { exact: false })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver equipo' })).toHaveAttribute('href', '/teams/team-1')
    expect(screen.queryByText(/necesitas/)).not.toBeInTheDocument()
  })

  it('otro deporte: solo dice cuántos pueden el mejor día', () => {
    renderPanel({ team: { ...teamSummary, sport: 'basquetbol' } })
    expect(screen.getByText('El sábado pueden 9.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Ver equipo' })).not.toBeInTheDocument()
  })

  it('sin desafíos por responder la fila no es un enlace', () => {
    renderPanel({ data: ready({ received: { status: 'ready', value: { total: 0, names: [] } } }) })
    expect(screen.queryByRole('link', { name: /Desafíos recibidos/ })).not.toBeInTheDocument()
    expect(screen.getByText('Nadie espera tu respuesta.')).toBeInTheDocument()
    expect(screen.getByText('desafíos por responder').closest('li')).toHaveTextContent('0')
  })

  it('un desafío y un día: singulares', () => {
    renderPanel({
      data: ready({
        received: { status: 'ready', value: { total: 1, names: ['Atlético Dávila'] } },
        sincePlayed: { status: 'ready', value: 1 },
      }),
    })
    expect(screen.getByText('desafío por responder')).toBeInTheDocument()
    expect(screen.getByText('sin jugar').closest('li')).toHaveTextContent('1 día')
    expect(screen.getByRole('link', { name: /Desafíos recibidos/ })).toHaveTextContent('Atlético Dávila espera tu respuesta')
  })

  it('sin partidos cerrados con resultado: no inventa "días sin jugar" y la fila conserva tres cifras', () => {
    const { container } = renderPanel({ data: ready({ sincePlayed: { status: 'ready', value: null } }) })
    expect(screen.queryByText('sin jugar')).not.toBeInTheDocument()
    expect(screen.getByText(NO_RESULTS_LABEL).closest('li')).toHaveTextContent('0')
    expect(container.querySelectorAll('.pzp-stat')).toHaveLength(3)
  })

  it('cada bloque falla por separado: el resto del panel sigue', () => {
    renderPanel({
      data: ready({
        availability: { status: 'error' },
        received: { status: 'error' },
        sincePlayed: { status: 'error' },
      }),
    })
    expect(screen.getByRole('heading', { level: 2, name: PANEL_EYEBROW })).toBeInTheDocument()
    expect(screen.getByText(AVAILABILITY_ERROR)).toBeInTheDocument()
    expect(screen.getByText(RECEIVED_ERROR)).toBeInTheDocument()
    expect(screen.getByText(RECEIVED_TITLE)).toBeInTheDocument()
    expect(screen.queryByText('sin jugar')).not.toBeInTheDocument()
    expect(screen.queryByText('desafíos por responder')).not.toBeInTheDocument()
  })

  it('cargando los datos: misma estructura con muestras invisibles', () => {
    const { container } = renderPanel({ data: LOADING })
    expect(screen.getByText(`${PANEL_EYEBROW} · Equipo 2`)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Cargando la disponibilidad…')
    expect(container.querySelectorAll('.pzp-stat')).toHaveLength(3)
    expect(container.querySelectorAll('.pzp-bar')).toHaveLength(7)
    expect(container.querySelector('.pzp-received')).not.toBeNull()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('sin equipo todavía (cargan los equipos): esqueleto del mismo alto', () => {
    const { container } = renderPanel({ team: null, data: LOADING })
    const skeleton = screen.getByTestId('panel-esqueleto')
    expect(skeleton).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('Cargando el panel del capitán…')
    expect(container.querySelectorAll('.pzp-stat')).toHaveLength(3)
    expect(container.querySelectorAll('.pzp-bar')).toHaveLength(7)
    expect(container.querySelector('.pzp-received')).not.toBeNull()
  })
})
