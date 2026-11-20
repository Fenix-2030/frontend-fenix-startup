import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CartelEnVivo } from './CartelEnVivo'

const team = { name: 'Halcones', logoUrl: null }
const props = { venueName: null, startIso: null, duration: 90, flying: false }

describe('CartelEnVivo (SCRUM-168)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('al elegir y cambiar de rival React no avisa de claves duplicadas entre el escudo y el nombre', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    const { rerender, getByTestId } = render(<CartelEnVivo team={team} rival={null} {...props} />)
    rerender(<CartelEnVivo team={team} rival={{ id: 'team-2', name: 'Leones', logoUrl: null }} {...props} />)
    rerender(<CartelEnVivo team={team} rival={{ id: 'team-3', name: 'Pumas', logoUrl: null }} {...props} />)

    const duplicateKey = consoleError.mock.calls.some((args) =>
      args.some((arg) => typeof arg === 'string' && arg.includes('same key')),
    )
    expect(duplicateKey).toBe(false)
    expect(getByTestId('cartel')).toHaveTextContent('Pumas')
  })
})
