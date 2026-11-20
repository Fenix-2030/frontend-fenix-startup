import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { makeMatch, makeRival } from '../../test/matches-fixtures'
import { ALREADY_CHALLENGED_LINK, RivalFicha } from './RivalFicha'

const rival = makeRival('team-2', 'Halcones del Pasaje', 2)
const H2H = { teamAWins: 1, teamBWins: 0, draws: 1, played: 2 }

function renderFicha(props: Partial<Parameters<typeof RivalFicha>[0]> = {}) {
  return render(
    <MemoryRouter>
      <RivalFicha rival={rival} headToHead={H2H} pending={null} {...props} />
    </MemoryRouter>,
  )
}

describe('RivalFicha (SCRUM-235)', () => {
  it('con historial: G-E-P, partidos jugados y comunas en común', () => {
    renderFicha()
    const ficha = screen.getByRole('group', { name: 'Ficha de Halcones del Pasaje' })
    const value = (term: string) => within(ficha).getByText(term).nextElementSibling
    expect(value('entre ustedes (G-E-P)')).toHaveTextContent('1-1-0')
    expect(value('partidos jugados')).toHaveTextContent('2')
    expect(value('comunas en común')).toHaveTextContent('2')
    expect(within(ficha).queryByRole('link')).not.toBeInTheDocument()
  })

  it('singulares', () => {
    renderFicha({
      rival: makeRival('team-2', 'Halcones del Pasaje', 1),
      headToHead: { teamAWins: 0, teamBWins: 1, draws: 0, played: 1 },
    })
    expect(screen.getByText('partido jugado')).toBeInTheDocument()
    expect(screen.getByText('comuna en común')).toBeInTheDocument()
  })

  it('"Ya te desafió": enlace al desafío sin responder', () => {
    renderFicha({ pending: makeMatch({ id: 'm-9' }) })
    expect(screen.getByText(/Ya te desafió\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: ALREADY_CHALLENGED_LINK })).toHaveAttribute('href', '/partidos/m-9')
  })

  it('sin historial pero con desafío pendiente: solo el aviso', () => {
    renderFicha({ headToHead: { teamAWins: 0, teamBWins: 0, draws: 0, played: 0 }, pending: makeMatch({ id: 'm-9' }) })
    expect(screen.queryByText('entre ustedes (G-E-P)')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: ALREADY_CHALLENGED_LINK })).toBeInTheDocument()
  })

  it('sin historial ni desafío pendiente no pinta nada (vista normal)', () => {
    const loading = renderFicha({ headToHead: null })
    expect(loading.container).toBeEmptyDOMElement()
    loading.unmount()
    const never = renderFicha({ headToHead: { teamAWins: 0, teamBWins: 0, draws: 0, played: 0 } })
    expect(never.container).toBeEmptyDOMElement()
  })
})
