import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { App } from './App'

describe('App', () => {
  it('renderiza la Home a través del router', () => {
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'Fénix' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Componente de ejemplo' })).toBeInTheDocument()
  })
})
