import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EnviadoEscena, EnviadoEstado } from './EnviadoEscena'
import { SENT_STEPS_LABEL } from './enviado'

describe('EnviadoEscena (SCRUM-239)', () => {
  it('escudos de los dos equipos, disco "vs" y sello; es decorativa', () => {
    const { container } = render(
      <EnviadoEscena team={{ name: 'Los Pumas', logoUrl: null }} rival={{ name: 'Leones', logoUrl: null }} />,
    )
    const scene = container.querySelector('.pzg-sent__scene') as HTMLElement
    expect(scene).toHaveAttribute('aria-hidden', 'true')
    expect(scene.querySelector('.pzg-sent__crest--left')).toHaveTextContent('LP')
    expect(scene.querySelector('.pzg-sent__crest--right')).toHaveTextContent('LE')
    expect(scene.querySelector('.pzg-sent__vs')).toHaveTextContent('vs')
    expect(scene.querySelector('.pzg-sent__stamp')).toHaveTextContent('Enviado')
  })

  it('con logo usa la imagen del equipo', () => {
    const { container } = render(
      <EnviadoEscena
        team={{ name: 'Los Pumas', logoUrl: 'https://cdn.example.test/pumas.png' }}
        rival={{ name: 'Leones', logoUrl: null }}
      />,
    )
    expect(container.querySelector('.pzg-sent__crest--left img')).toHaveAttribute('src', 'https://cdn.example.test/pumas.png')
  })
})

describe('EnviadoEstado (SCRUM-239)', () => {
  it('lista ordenada con el paso actual marcado y el estado de cada uno en texto', () => {
    render(<EnviadoEstado rivalName="Leones" />)
    const list = screen.getByRole('list', { name: SENT_STEPS_LABEL })
    expect(list.tagName).toBe('OL')
    const items = within(list).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'Desafío enviado (listo)',
      'Esperando a Leones (ahora)',
      '¡Se juega! (falta)',
    ])
    expect(items.map((item) => item.getAttribute('data-state'))).toEqual(['done', 'current', 'pending'])
    expect(items[1]).toHaveAttribute('aria-current', 'step')
    expect(items[0]).not.toHaveAttribute('aria-current')
    // Solo lo ya hecho lleva el check que se traza.
    expect(items[0].querySelector('path.pzg-sent__check')).toHaveAttribute('pathLength', '1')
    expect(items[1].querySelector('svg')).toBeNull()
    expect(items[0].querySelector('.pzg-sent__mark')).toHaveAttribute('aria-hidden', 'true')
  })
})
