import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Banner } from './Banner'
import { Tabs } from './Tabs'

describe('Banner', () => {
  it('error: role=alert y botón Reintentar', async () => {
    const onRetry = vi.fn()
    render(<Banner onRetry={onRetry}>Falló</Banner>)
    expect(screen.getByRole('alert')).toHaveTextContent('Falló')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('aviso sin rol cuando role=null', () => {
    render(
      <Banner tone="warning" role={null}>
        Ojo
      </Banner>,
    )
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('Tabs', () => {
  it('flechas mueven la selección y el foco', async () => {
    const onSelect = vi.fn()
    render(
      <Tabs
        label="Prueba"
        items={['a', 'b'] as const}
        selected="a"
        onSelect={onSelect}
        tabId={(item) => `t-${item}`}
        panelId={(item) => `p-${item}`}
        renderTab={(item) => item.toUpperCase()}
      />,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'A' }))
    expect(onSelect).not.toHaveBeenCalled()
    await user.keyboard('{ArrowRight}')
    expect(onSelect).toHaveBeenCalledWith('b')
    expect(screen.getByRole('tab', { name: 'B' })).toHaveFocus()
  })
})
