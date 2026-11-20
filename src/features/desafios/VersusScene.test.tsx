import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { VersusScene } from './VersusScene'
import type { VersusSceneProps } from './VersusScene'

const BASE: VersusSceneProps = {
  proponente: { name: 'Halcones del Barrio', logoUrl: 'https://cdn.example/halcones.png' },
  rival: { name: 'Leones', logoUrl: 'https://cdn.example/leones.png' },
  venue: 'Cancha Ñuñoa',
  comuna: 'Ñuñoa',
  day: 'sábado 26 de octubre',
  hour: '18:00',
  duration: '90 minutos',
  basket: false,
  outcome: 'pending',
  reveal: false,
  celebrate: false,
}

const escudos = (container: HTMLElement) => Array.from(container.querySelectorAll<HTMLElement>('.pzd-escudo'))

describe('VersusScene · escudos (SCRUM-128, escudo único de features/desafios/Escudo.tsx)', () => {
  it('AC-2: con logo válido se ve el logo en ambos lados, con las clases del versus', () => {
    const { container } = render(<VersusScene {...BASE} />)
    const [left, right] = escudos(container)
    expect(left).toHaveClass('pzd-escudo', 'pzd-escudo--proponente')
    expect(right).toHaveClass('pzd-escudo', 'pzd-escudo--rival')
    expect(left.querySelector('img.pzd-escudo__logo')).toHaveAttribute('src', BASE.proponente.logoUrl)
    expect(right.querySelector('img.pzd-escudo__logo')).toHaveAttribute('src', BASE.rival?.logoUrl)
    expect(container.querySelector('.pzb-escudo')).toBeNull()
  })

  it('AC-3: si el logo falla (onerror) quedan las iniciales; sin rival, "?"', () => {
    const { container, rerender } = render(<VersusScene {...BASE} />)
    const left = escudos(container)[0]
    fireEvent.error(left.querySelector('img') as HTMLImageElement)
    expect(left.querySelector('img')).toBeNull()
    expect(left.querySelector('.pzd-escudo__initials')).toHaveTextContent('HD')
    // El otro lado no se entera del fallo.
    expect(escudos(container)[1].querySelector('img')).not.toBeNull()

    rerender(<VersusScene {...BASE} rival={null} />)
    const right = escudos(container)[1]
    expect(right.querySelector('.pzd-escudo__initials')).toHaveTextContent('?')
    expect(container.querySelector('.pzd-team--rival .pzd-team__name')).toHaveTextContent('Sin rival')
  })

  it('sin logo (null o vacío) muestra las iniciales sin pedir imagen', () => {
    const { container } = render(
      <VersusScene {...BASE} proponente={{ name: 'Halcones', logoUrl: null }} rival={{ name: 'Leones', logoUrl: '' }} />,
    )
    expect(container.querySelector('img')).toBeNull()
    expect(escudos(container).map((e) => e.textContent)).toEqual(['HA', 'LE'])
  })
})
