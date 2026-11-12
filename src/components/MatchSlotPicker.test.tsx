import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CartelMini } from '../features/desafios/CartelMini'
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
