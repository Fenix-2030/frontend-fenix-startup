import { act, render, screen } from '@testing-library/react'
import { Suspense } from 'react'
import { PreloadPage } from '../components/PreloadPage'
import { describe, expect, it, vi } from 'vitest'
import { lazyPage } from './lazyPage'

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

  it('preload no rechaza si el chunk falla; el fallo queda guardado y el render lo lanza al error boundary', async () => {
    const load = vi.fn(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')))
    const Page = lazyPage(load)

    await expect(Page.preload()).resolves.toBeUndefined()
    await Page.preload()
    expect(load).toHaveBeenCalledTimes(1)
    expect(() => Page({})).toThrow('Failed to fetch dynamically imported module')
  })

  it('retry olvida el fallo guardado: el siguiente preload vuelve a pedir el chunk (SCRUM-208)', async () => {
    const load = vi
      .fn<() => Promise<typeof Pagina>>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'))
      .mockResolvedValueOnce(Pagina)
    const Page = lazyPage(load)

    await Page.preload()
    expect(() => Page({})).toThrow('Failed to fetch dynamically imported module')

    Page.retry()
    await Page.preload()
    render(<Page />)

    expect(load).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('heading', { name: 'Página' })).toBeInTheDocument()
  })

  it('retry no hace nada si el chunk ya bajó (no se vuelve a pedir)', async () => {
    const load = vi.fn(() => Promise.resolve(Pagina))
    const Page = lazyPage(load)

    await Page.preload()
    Page.retry()
    await Page.preload()

    expect(load).toHaveBeenCalledTimes(1)
  })

  it('una pieza diferida con props (review B3): muestra el fallback de Suspense mientras baja y después pinta con sus props', async () => {
    function Saludo({ nombre }: { nombre: string }) {
      return <p>Hola {nombre}</p>
    }
    let resolver: (component: typeof Saludo) => void = () => {}
    const load = vi.fn(() => new Promise<typeof Saludo>((done) => (resolver = done)))
    const LazySaludo = lazyPage(load)

    render(
      <Suspense fallback={<p>Cargando pieza</p>}>
        <LazySaludo nombre="Halcones" />
      </Suspense>,
    )

    expect(screen.getByText('Cargando pieza')).toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(1)
    await act(async () => resolver(Saludo))
    expect(await screen.findByText('Hola Halcones')).toBeInTheDocument()
    expect(screen.queryByText('Cargando pieza')).not.toBeInTheDocument()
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
