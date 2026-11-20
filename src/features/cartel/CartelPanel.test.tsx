import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeCanvasEnv } from '../../test/fakeCanvas'
import { CartelPanel } from './CartelPanel'
import type { CartelData } from './cartelData'
import type { CartelEnv } from './renderCartel'

const DATA: CartelData = {
  proponente: { name: 'Halcones', logoUrl: null },
  rival: { name: 'Leones', logoUrl: null },
  venue: 'Cancha Ñuñoa',
  comuna: 'Ñuñoa',
  day: 'sábado 26 de octubre',
  hour: '18:00',
}

const ALT = 'Cartel del partido: Halcones contra Leones, en Cancha Ñuñoa, Ñuñoa, sábado 26 de octubre a las 18:00. Fénix.'

const live = () => document.querySelector('.pzk p[aria-live="polite"]')
const cartelEvents = () => (window.dataLayer ?? []).filter((entry) => (entry as { event?: string }).event === 'cartel_compartido')

describe('CartelPanel (SCRUM-81)', () => {
  let urls: string[]

  beforeEach(() => {
    window.dataLayer = []
    urls = []
    let n = 0
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      n += 1
      const url = `blob:cartel-${n}`
      urls.push(url)
      return url
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('AC-1/AC-3/AC-5/AC-6: genera, muestra la vista previa con alt y comparte con el menú nativo', async () => {
    const { env } = makeCanvasEnv()
    const share = vi.fn(() => Promise.resolve())
    const user = userEvent.setup()
    render(<CartelPanel data={DATA} env={env} nav={{ share, canShare: () => true }} />)

    expect(screen.getByRole('heading', { level: 2, name: 'Tu cartel del partido' })).toBeInTheDocument()
    expect(screen.getByText('Preparando tu cartel…')).toBeInTheDocument()
    const preview = await screen.findByRole('img', { name: ALT })
    expect(preview).toHaveAttribute('src', 'blob:cartel-1')
    expect(preview).toHaveAttribute('width', '1080')
    expect(preview).toHaveAttribute('height', '1350')
    expect(screen.queryByText('Preparando tu cartel…')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Compartir cartel' }))

    expect(share).toHaveBeenCalledTimes(1)
    const [payload] = share.mock.calls[0] as unknown as [{ files: File[]; text: string }]
    expect(payload.files[0].name).toBe('cartel-fenix-1080x1350.png')
    expect(payload.files[0].type).toBe('image/png')
    expect(payload.text).toContain(`${window.location.origin}/?utm_source=cartel`)
    await waitFor(() => expect(live()).toHaveTextContent('Cartel compartido.'))
    expect(cartelEvents()).toEqual([{ event: 'cartel_compartido', method: 'share', format: 'post' }])
  })

  it('historia (1080×1920) sin Web Share: "Descargar cartel" descarga el PNG y lo anuncia', async () => {
    const { env } = makeCanvasEnv()
    const downloads: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })
    const user = userEvent.setup()
    render(<CartelPanel data={DATA} env={env} nav={{}} />)

    await screen.findByRole('img', { name: ALT })
    await user.click(screen.getByRole('radio', { name: 'Historia · 1080×1920' }))
    const preview = screen.getByRole('img', { name: ALT })
    expect(preview).toHaveAttribute('src', 'blob:cartel-2')
    expect(preview).toHaveAttribute('data-format', 'story')
    expect(preview).toHaveAttribute('height', '1920')

    await user.click(screen.getByRole('button', { name: 'Descargar cartel' }))
    expect(downloads).toEqual(['cartel-fenix-1080x1920.png'])
    await waitFor(() => expect(live()).toHaveTextContent('Cartel descargado.'))
    expect(cartelEvents()).toEqual([{ event: 'cartel_compartido', method: 'download', format: 'story' }])
  })

  it('formato con teclado: el grupo de radios se recorre con flechas', async () => {
    const user = userEvent.setup()
    render(<CartelPanel data={DATA} env={makeCanvasEnv().env} nav={{}} />)
    await screen.findByRole('img', { name: ALT })
    const post = screen.getByRole('radio', { name: 'Publicación · 1080×1350' })
    expect(post).toBeChecked()
    post.focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: 'Historia · 1080×1920' })).toBeChecked()
    expect(screen.getByRole('group', { name: 'Formato del cartel' })).toBeInTheDocument()
  })

  it('cerrar el menú nativo no mide el evento y lo anuncia', async () => {
    const share = vi.fn(() => Promise.reject(new DOMException('cancelado', 'AbortError')))
    const user = userEvent.setup()
    render(<CartelPanel data={DATA} env={makeCanvasEnv().env} nav={{ share, canShare: () => true }} />)
    await user.click(await screen.findByRole('button', { name: 'Compartir cartel' }))
    await waitFor(() => expect(live()).toHaveTextContent('No se compartió el cartel.'))
    expect(cartelEvents()).toEqual([])
    expect(screen.getByRole('button', { name: 'Compartir cartel' })).toBeEnabled()
  })

  it('mientras se comparte, el botón queda aria-disabled (sin doble envío) y conserva el foco', async () => {
    let finish: () => void = () => undefined
    const share = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))
    const user = userEvent.setup()
    render(<CartelPanel data={DATA} env={makeCanvasEnv().env} nav={{ share, canShare: () => true }} />)
    const button = await screen.findByRole('button', { name: 'Compartir cartel' })
    await user.click(button)
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).toHaveFocus()
    await user.click(button)
    expect(share).toHaveBeenCalledTimes(1)
    finish()
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'))
  })

  it('SCRUM-129 AC-5: al terminar de compartir o descargar, el foco queda en el botón (no en <body>)', async () => {
    const share = vi.fn(async () => {
      // El menú nativo se lleva el foco mientras está abierto.
      ;(document.activeElement as HTMLElement | null)?.blur()
    })
    const user = userEvent.setup()
    render(<CartelPanel data={DATA} env={makeCanvasEnv().env} nav={{ share, canShare: () => true }} />)
    const button = await screen.findByRole('button', { name: 'Compartir cartel' })
    await user.click(button)
    await waitFor(() => expect(live()).toHaveTextContent('Cartel compartido.'))
    expect(document.activeElement).toBe(button)
  })

  it('SCRUM-129 AC-4: si compartir lanza, el botón vuelve a estar usable y se anuncia el error', async () => {
    const share = vi.fn(() => Promise.reject(new Error('NotAllowedError')))
    const user = userEvent.setup()
    // Sin canShare → descarga; la descarga falla al crear la URL.
    const { env } = makeCanvasEnv()
    render(<CartelPanel data={DATA} env={env} nav={{ share, canShare: () => false }} />)
    const button = await screen.findByRole('button', { name: 'Descargar cartel' })
    vi.mocked(URL.createObjectURL).mockImplementation(() => {
      throw new Error('sin memoria')
    })
    await user.click(button)
    await waitFor(() => expect(live()).toHaveTextContent('No pudimos compartir el cartel. Intenta de nuevo.'))
    expect(button).not.toHaveAttribute('aria-disabled')
    expect(button).toHaveFocus()
    expect(cartelEvents()).toEqual([])
  })

  it('si no se puede generar: alerta con Reintentar, que vuelve a generar', async () => {
    const working = makeCanvasEnv().env
    let fail = true
    const env: CartelEnv = {
      ...working,
      createCanvas: (width, height) => {
        if (fail) {
          throw new Error('sin memoria')
        }
        return working.createCanvas(width, height)
      },
    }
    const user = userEvent.setup()
    render(<CartelPanel data={DATA} env={env} nav={{}} />)

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos crear el cartel. Intenta de nuevo.')
    expect(screen.queryByRole('button', { name: 'Descargar cartel' })).not.toBeInTheDocument()
    fail = false
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('img', { name: ALT })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('libera las URL de la vista previa al desmontar', async () => {
    const { unmount } = render(<CartelPanel data={DATA} env={makeCanvasEnv().env} nav={{}} />)
    await screen.findByRole('img', { name: ALT })
    unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:cartel-1')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:cartel-2')
  })

  it('desmontado antes de terminar: no crea URL ni actualiza el estado', async () => {
    let resolveFonts: () => void = () => undefined
    const env: CartelEnv = { ...makeCanvasEnv().env, fontsReady: () => new Promise((resolve) => (resolveFonts = resolve)) }
    const { unmount } = render(<CartelPanel data={DATA} env={env} nav={{}} />)
    unmount()
    resolveFonts()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(urls).toEqual([])
  })

  it('desmontado antes de un error: no muestra la alerta', async () => {
    let rejectFonts: (error: Error) => void = () => undefined
    const env: CartelEnv = { ...makeCanvasEnv().env, fontsReady: () => new Promise((_, reject) => (rejectFonts = reject)) }
    const { unmount } = render(<CartelPanel data={DATA} env={env} nav={{}} />)
    unmount()
    rejectFonts(new Error('x'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
