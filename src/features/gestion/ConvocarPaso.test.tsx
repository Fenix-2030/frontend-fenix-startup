import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CALLUP_MAX_PLAYERS } from '../../services/callup'
import { ConvocarPaso } from './ConvocarPaso'
import type { ConvocarPasoProps } from './ConvocarPaso'
import { CALLUP_HINT, CALLUP_LATER_LABEL, CALLUP_LIMIT_TEXT, NO_PRESELECTION_TEXT } from './convocar'
import type { Picks, RosterPlayer } from './convocar'

const ROSTER: RosterPlayer[] = [
  { userId: 'u1', name: 'Ana Rojas', isCaptain: true },
  { userId: 'u2', name: 'Beto', isCaptain: false },
  { userId: 'u3', name: 'Caro', isCaptain: false },
]

function renderStep(props: Partial<ConvocarPasoProps> = {}) {
  const onToggle = vi.fn()
  const onLater = vi.fn()
  render(
    <ConvocarPaso
      roster={ROSTER}
      picks={{ u1: 'titular', u2: 'banca' }}
      onToggle={onToggle}
      needed={7}
      hasAvailability
      missing={null}
      onLater={onLater}
      {...props}
    />,
  )
  return { onToggle, onLater, user: userEvent.setup() }
}

describe('ConvocarPaso (SCRUM-237)', () => {
  it('una ficha por persona con su estado a la vista y en el nombre accesible', () => {
    renderStep()
    const ana = screen.getByRole('button', { name: 'Ana Rojas, capitán, titular. Toca para pasar a la banca.' })
    expect(ana).toHaveAttribute('data-role', 'titular')
    expect(ana).toHaveAttribute('type', 'button')
    expect(ana.querySelector('.pzg-player__disc')).toHaveTextContent('AR')
    expect(ana.querySelector('.pzg-player__disc')).toHaveAttribute('data-captain', 'true')
    expect(ana.querySelector('.pzg-player__role')).toHaveTextContent('Titular')

    const beto = screen.getByRole('button', { name: 'Beto, en la banca. Toca para dejar fuera.' })
    expect(beto).toHaveAttribute('data-role', 'banca')
    expect(beto.querySelector('.pzg-player__disc')).not.toHaveAttribute('data-captain')
    expect(beto.querySelector('.pzg-player__role')).toHaveTextContent('Banca')

    const caro = screen.getByRole('button', { name: 'Caro, fuera de la convocatoria. Toca para convocar de titular.' })
    expect(caro).toHaveAttribute('data-role', 'fuera')
    expect(caro.querySelector('.pzg-player__role')).toHaveTextContent('Fuera')
  })

  it('conteo contra el formato (anunciado al cambiar), ayuda y aviso al equipo', () => {
    renderStep()
    const counts = screen.getByText('1 de 7 titulares · 1 en banca')
    expect(counts).toHaveAttribute('aria-live', 'polite')
    expect(screen.getByText(CALLUP_HINT)).toBeInTheDocument()
    expect(screen.getByText('Les avisamos a los 2 cuando el rival acepte.')).toBeInTheDocument()
  })

  it('un toque en la ficha avisa a quién mover; "Convocar después" deja el paso', async () => {
    const { onToggle, onLater, user } = renderStep()
    await user.click(screen.getByRole('button', { name: /^Beto/ }))
    expect(onToggle).toHaveBeenCalledWith('u2')
    await user.click(screen.getByRole('button', { name: CALLUP_LATER_LABEL }))
    expect(onLater).toHaveBeenCalledTimes(1)
  })

  it('sin saber quién puede: lo dice, no preelige y no promete avisos', () => {
    renderStep({ picks: {}, hasAvailability: false, needed: null })
    expect(screen.getByText(`${NO_PRESELECTION_TEXT} ${CALLUP_HINT}`)).toBeInTheDocument()
    expect(screen.getByText('0 titulares · 0 en banca')).toBeInTheDocument()
    expect(document.querySelector('.pzg-squad__notice')).toBeEmptyDOMElement()
  })

  it('si el motivo de no preelegir es otro (falta la hora), dice ese y no culpa al plantel', () => {
    renderStep({ picks: {}, hasAvailability: false, hint: 'Elige la hora para ver quiénes pueden.' })
    expect(screen.getByText(`Elige la hora para ver quiénes pueden. ${CALLUP_HINT}`)).toBeInTheDocument()
    expect(screen.queryByText(new RegExp(NO_PRESELECTION_TEXT))).not.toBeInTheDocument()
  })

  it('muestra quiénes no marcaron que pueden', () => {
    renderStep({ missing: 'No marcó que puede el martes: Caro.' })
    expect(screen.getByText('No marcó que puede el martes: Caro.')).toBeInTheDocument()
  })

  it('con el tope de convocados lo avisa', () => {
    const roster = Array.from({ length: CALLUP_MAX_PLAYERS }, (_, index) => ({
      userId: `p${index}`,
      name: `Jugador ${index}`,
      isCaptain: false,
    }))
    const picks: Picks = Object.fromEntries(roster.map((player) => [player.userId, 'titular' as const]))
    renderStep({ roster, picks })
    expect(screen.getByText(CALLUP_LIMIT_TEXT)).toBeInTheDocument()
  })

  it('mientras se envía, las fichas y "Convocar después" quedan deshabilitados', () => {
    renderStep({ disabled: true })
    expect(screen.getByRole('button', { name: /^Beto/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: CALLUP_LATER_LABEL })).toBeDisabled()
  })
})
