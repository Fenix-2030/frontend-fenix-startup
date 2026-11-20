import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CartelMini } from '../features/desafios/CartelMini'
import type { Crew } from '../features/gestion/gestion'
import { makeTeamAvailability } from '../test/availability-fixtures'
import { MatchSlotPicker } from './MatchSlotPicker'
import type { MatchSlotPickerProps } from './MatchSlotPicker'

/*
 * SCRUM-165 · casos del paso de horario que el wizard (NewMatch.test.tsx) no alcanza: sin cancha,
 * error del día y el scroll del día enfocado con el teclado. Reloj fijo: 12:00 del 1-mar-2031 en Chile.
 */
const NOW = new Date('2031-03-01T15:00:00.000Z')

function renderPicker(overrides: Partial<MatchSlotPickerProps> = {}, path = '/partidos/nuevo') {
  const props: MatchSlotPickerProps = {
    dayKey: '2031-03-02',
    minDay: '2031-03-02',
    maxDay: '2031-03-15',
    onDayChange: vi.fn(),
    duration: 90,
    onDurationChange: vi.fn(),
    selectedStart: '',
    onStartChange: vi.fn(),
    block: null,
    onBlockChange: vi.fn(),
    hasVenue: true,
    occupancy: { status: 'ready', blocks: [] },
    onRetryOccupancy: vi.fn(),
    errors: {},
    now: NOW,
    ...overrides,
  }
  render(
    <MemoryRouter initialEntries={[path]}>
      <MatchSlotPicker {...props} />
    </MemoryRouter>,
  )
  return props
}

describe('MatchSlotPicker (SCRUM-165)', () => {
  afterEach(() => {
    delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView
  })

  it('sin cancha: pide elegirla y no muestra pestañas ni inicios', () => {
    renderPicker({ hasVenue: false })
    expect(screen.getByText('Elige una cancha para ver sus horarios.')).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.getByText('Elige la hora de inicio')).toBeInTheDocument()
  })

  it('error del día: visible bajo la tira y enlazado al grupo', () => {
    renderPicker({ errors: { day: 'Elige un día entre mañana y los próximos 14 días' } })
    const group = screen.getByRole('group', { name: 'Día' })
    expect(group).toHaveAccessibleDescription('Elige un día entre mañana y los próximos 14 días')
    expect(group).toHaveAttribute('tabindex', '-1')
  })

  it('con el teclado, el día elegido se lleva a la vista (suave en 3D, sin animación en 2D)', async () => {
    const scroll = vi.fn()
    HTMLElement.prototype.scrollIntoView = scroll
    const user = userEvent.setup()
    const props = renderPicker()
    screen.getByRole('radio', { name: 'domingo 2 de marzo' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(props.onDayChange).toHaveBeenCalledWith('2031-03-03')
    expect(scroll).toHaveBeenCalledWith({ inline: 'nearest', block: 'nearest', behavior: 'smooth' })
  })

  it('versión 2D (?reduced=1): el scroll del día no se anima', async () => {
    const scroll = vi.fn()
    HTMLElement.prototype.scrollIntoView = scroll
    const user = userEvent.setup()
    renderPicker({}, '/partidos/nuevo?reduced=1')
    screen.getByRole('radio', { name: 'domingo 2 de marzo' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(scroll).toHaveBeenCalledWith({ inline: 'nearest', block: 'nearest', behavior: 'auto' })
  })
})

describe('CartelMini (SCRUM-165)', () => {
  it('sin rival ni cancha: "Tu rival" y solo el día', () => {
    render(
      <CartelMini
        team={{ name: 'Los Pumas', logoUrl: null }}
        rival={null}
        venueName={null}
        dayKey="2031-03-02"
        startIso={null}
        duration={90}
      />,
    )
    const mini = screen.getByTestId('cartel-mini')
    expect(mini).toHaveAttribute('aria-hidden', 'true')
    expect(mini).toHaveTextContent('Los Pumas vs Tu rival')
    expect(mini).toHaveTextContent('dom 2 · elige la hora')
    expect(mini.textContent?.endsWith('elige la hora')).toBe(true)
  })
})

/*
 * SCRUM-236 · Con la disponibilidad del equipo, cada día y cada hora dicen cuántos pueden.
 * 2-mar-2031 es domingo (día 7) y 3-mar, lunes (día 1).
 */
describe('MatchSlotPicker · disponibles del equipo (SCRUM-236)', () => {
  const crew: Crew = {
    availability: makeTeamAvailability({ '7-manana': 3, '7-tarde': 9, '7-noche': 6, '1-noche': 5 }),
    needed: 7,
  }

  it('sin disponibilidad es la vista normal: días y horas sin conteo ni frase', () => {
    renderPicker()
    expect(screen.getByRole('radio', { name: 'domingo 2 de marzo' })).toBeInTheDocument()
    expect(document.querySelector('.pzl-day__crew')).toBeNull()
    expect(document.querySelector('.pzl-chip__crew')).toBeNull()
    expect(document.querySelector('.pzg-crew')).toBeNull()
    expect(document.querySelector('.pzl-day[data-crew]')).toBeNull()
  })

  it('cada día muestra sus disponibles y si alcanza para el formato', () => {
    renderPicker({ crew })
    const sunday = screen.getByRole('radio', { name: 'domingo 2 de marzo, 9 disponibles, te sobran 2' })
    expect(sunday.closest('label')).toHaveAttribute('data-crew', 'sobra')
    expect(sunday.closest('label')?.querySelector('.pzl-day__crew')).toHaveTextContent('9')
    const monday = screen.getByRole('radio', { name: 'lunes 3 de marzo, 5 disponibles, faltan 2' })
    expect(monday.closest('label')).toHaveAttribute('data-crew', 'falta')
    const tuesday = screen.getByRole('radio', { name: 'martes 4 de marzo, 0 disponibles, faltan 7' })
    expect(tuesday.closest('label')?.querySelector('.pzl-day__crew')).toHaveTextContent('0')
    // La semana siguiente repite el conteo de su día de la semana (la disponibilidad es semanal).
    expect(screen.getByRole('radio', { name: 'domingo 9 de marzo, 9 disponibles, te sobran 2' })).toBeInTheDocument()
  })

  it('sin formato muestra el conteo, sin afirmar si sobra o falta', () => {
    renderPicker({ crew: { ...crew, needed: null } })
    const sunday = screen.getByRole('radio', { name: 'domingo 2 de marzo, 9 disponibles' })
    expect(sunday.closest('label')).toHaveAttribute('data-crew', 'sin-formato')
    expect(screen.getByText('Los domingos pueden 9 en la tarde.')).toBeInTheDocument()
  })

  it('sin hora elegida, la frase es la mejor franja del día', () => {
    renderPicker({ crew })
    expect(screen.getByText('Los domingos pueden 9 en la tarde. Te sobran 2.')).toHaveClass('pzg-crew')
  })

  it('cada hora libre lleva el conteo de su franja, sin cambiar su nombre accesible', () => {
    renderPicker({ crew, block: 'tarde' })
    const five = screen.getByRole('radio', { name: '17:00' })
    expect(five.closest('label')?.querySelector('.pzl-chip__crew')).toHaveTextContent('pueden 9')
    expect(five.closest('label')?.querySelector('.pzl-chip__crew')).toHaveAttribute('aria-hidden', 'true')
    // 12:00 es de la franja mañana (8–13) aunque esté en la pestaña Tarde.
    expect(screen.getByRole('radio', { name: '12:00' }).closest('label')?.querySelector('.pzl-chip__crew')).toHaveTextContent('pueden 3')
  })

  it('una hora tomada no muestra conteo (ya dice "Tomado")', () => {
    renderPicker({
      crew,
      block: 'tarde',
      occupancy: { status: 'ready', blocks: [{ startAt: '2031-03-02T20:00:00.000Z', endAt: '2031-03-02T21:30:00.000Z' }] },
    })
    const taken = screen.getByRole('radio', { name: '17:00' }).closest('label') as HTMLElement
    expect(taken).toHaveAttribute('data-off', '')
    expect(taken.querySelector('.pzl-chip__crew')).toBeNull()
  })

  it('con hora elegida, el resumen (aria-live) suma los que pueden a esa hora', () => {
    // 20:00 en Chile (UTC−3) el 2-mar = 23:00Z.
    renderPicker({ crew, selectedStart: '2031-03-02T23:00:00.000Z' })
    const line = screen.getByText('A las 20:00 pueden 6. Te falta 1.')
    expect(line.closest('.pzl-pick')).toHaveAttribute('aria-live', 'polite')
    // La frase del día sigue bajo la tira.
    expect(screen.getByText('Los domingos pueden 9 en la tarde. Te sobran 2.')).toBeInTheDocument()
  })

  it('una franja en la que nadie o solo uno puede lo dice en la hora', () => {
    renderPicker({
      crew: { availability: makeTeamAvailability({ '7-tarde': 1 }), needed: null },
      block: 'tarde',
    })
    expect(screen.getByRole('radio', { name: '17:00' }).closest('label')?.querySelector('.pzl-chip__crew')).toHaveTextContent('puede 1')
    expect(screen.getByRole('radio', { name: '12:00' }).closest('label')?.querySelector('.pzl-chip__crew')).toHaveTextContent('nadie')
  })
})
