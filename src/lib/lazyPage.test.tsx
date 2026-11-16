import { render, screen } from '@testing-library/react'
import { PreloadPage } from '../components/PreloadPage'
import { describe, expect, it, vi } from 'vitest'
import { lazyPage, retryFailedPages } from './lazyPage'

function Pagina() {
  return <h1>Página</h1>
}

describe('lazyPage (SCRUM-190)', () => {
  it('preload baja el chunk una sola vez y después la página pinta en el primer render, sin Suspense', async () => {
    const load = vi.fn(() => Promise.resolve(Pagina))
    const Page = lazyPage(load)

    await Page.preload()
    await Page.preload()
    render(<Page />)

    expect(load).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('heading', { name: 'Página' })).toBeInTheDocument()
  })

  it('preload no rechaza si el chunk falla; el fallo queda guardado hasta retryFailedPages', async () => {
    const load = vi
      .fn<() => Promise<typeof Pagina>>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'))
      .mockResolvedValueOnce(Pagina)
    const Page = lazyPage(load)

    await expect(Page.preload()).resolves.toBeUndefined()
    await Page.preload()
    expect(load).toHaveBeenCalledTimes(1)

    retryFailedPages()
    await Page.preload()
    expect(load).toHaveBeenCalledTimes(2)
    render(<Page />)
    expect(screen.getByRole('heading', { name: 'Página' })).toBeInTheDocument()
  })
})

describe('PreloadPage (SCRUM-190)', () => {
  it('pide el chunk de la página al montar sin pintarla; con un elemento no diferido no hace nada', () => {
    const load = vi.fn(() => Promise.resolve(Pagina))
    const Page = lazyPage(load)

    const { container } = render(
      <>
        <PreloadPage page={<Page />} />
        <PreloadPage page={<Pagina />} />
      </>,
    )

    expect(load).toHaveBeenCalledTimes(1)
    expect(container).toBeEmptyDOMElement()
  })
})
