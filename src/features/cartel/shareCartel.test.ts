import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { canShareFiles, downloadFile, shareOrDownload } from './shareCartel'

const file = new File(['png'], 'cartel-fenix-1080x1350.png', { type: 'image/png' })
const SHARE = { title: 'Halcones vs Leones', text: 'Arma tu partido en Fénix: https://x/?utm_source=cartel' }

describe('shareCartel (SCRUM-81, AC-3)', () => {
  let click: ReturnType<typeof vi.spyOn>
  let downloads: string[]

  beforeEach(() => {
    vi.useFakeTimers()
    downloads = []
    click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:cartel')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('canShareFiles: requiere share y canShare({ files }) verdadero', () => {
    expect(canShareFiles(file, {})).toBe(false)
    expect(canShareFiles(file, { canShare: () => true })).toBe(false)
    expect(canShareFiles(file, { share: vi.fn(), canShare: () => false })).toBe(false)
    expect(
      canShareFiles(file, {
        share: vi.fn(),
        canShare: () => {
          throw new TypeError('files no soportado')
        },
      }),
    ).toBe(false)
    const canShare = vi.fn(() => true)
    expect(canShareFiles(file, { share: vi.fn(), canShare })).toBe(true)
    expect(canShare).toHaveBeenCalledWith({ files: [file] })
  })

  it('mobile con soporte: abre el menú nativo con el PNG y el texto', async () => {
    const share = vi.fn(() => Promise.resolve())
    expect(await shareOrDownload(file, SHARE, { share, canShare: () => true })).toBe('shared')
    expect(share).toHaveBeenCalledWith({ files: [file], title: SHARE.title, text: SHARE.text })
    expect(click).not.toHaveBeenCalled()
  })

  it('cerrar el menú nativo (AbortError) no descarga', async () => {
    const share = vi.fn(() => Promise.reject(new DOMException('cancelado', 'AbortError')))
    expect(await shareOrDownload(file, SHARE, { share, canShare: () => true })).toBe('cancelled')
    expect(click).not.toHaveBeenCalled()
  })

  it.each([new DOMException('sin gesto', 'NotAllowedError'), new TypeError('falló')])(
    'si compartir falla por otro motivo (%s), descarga',
    async (error) => {
      const share = vi.fn(() => Promise.reject(error))
      expect(await shareOrDownload(file, SHARE, { share, canShare: () => true })).toBe('downloaded')
      expect(downloads).toEqual(['cartel-fenix-1080x1350.png'])
    },
  )

  it('desktop / sin soporte: descarga el PNG y libera la URL después', async () => {
    expect(await shareOrDownload(file, SHARE, {})).toBe('downloaded')
    expect(downloads).toEqual(['cartel-fenix-1080x1350.png'])
    expect(document.querySelector('a[download]')).toBeNull()
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:cartel')
  })

  it('downloadFile usa el nombre del archivo', () => {
    downloadFile(new File(['x'], 'cartel-fenix-1080x1920.png'))
    expect(downloads).toEqual(['cartel-fenix-1080x1920.png'])
  })
})
