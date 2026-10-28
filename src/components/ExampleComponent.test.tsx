import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { ExampleComponent } from './ExampleComponent'

describe('ExampleComponent', () => {
  it('muestra el título y el contador inicial en 0', () => {
    render(<ExampleComponent title="Ejemplo" />)
    expect(screen.getByRole('heading', { name: 'Ejemplo' })).toBeInTheDocument()
    expect(screen.getByTestId('counter')).toHaveTextContent('Contador: 0')
  })

  it('incrementa el contador al pulsar el botón', async () => {
    const user = userEvent.setup()
    render(<ExampleComponent title="Ejemplo" />)
    const button = screen.getByRole('button', { name: 'Incrementar' })

    await user.click(button)
    await user.click(button)

    expect(screen.getByTestId('counter')).toHaveTextContent('Contador: 2')
  })
})
