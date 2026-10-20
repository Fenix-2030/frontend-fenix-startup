import { render, screen } from '@testing-library/react'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { App } from './App'
import { routes } from './router'

function renderRoutes(path: string) {
  // Router de memoria por test: sin estado de navegación compartido.
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
}

describe('App', () => {
  it('renderiza la Home a través del router', () => {
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'Fénix' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Componente de ejemplo' })).toBeInTheDocument()
  })
})

describe('router (createMemoryRouter por test)', () => {
  it('renderiza la Home en la ruta raíz', () => {
    renderRoutes('/')
    expect(screen.getByRole('heading', { level: 1, name: 'Fénix' })).toBeInTheDocument()
  })

  it('redirige rutas desconocidas a la Home', () => {
    renderRoutes('/ruta-inexistente')
    expect(screen.getByRole('heading', { level: 1, name: 'Fénix' })).toBeInTheDocument()
  })
})
