import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeImage, makeCanvasEnv } from '../../test/fakeCanvas'
import type { CartelData } from './cartelData'
import { browserCartelEnv, fitText, loadImageWithCors, readableLogo, renderCartels } from './renderCartel'

const DATA: CartelData = {
  proponente: { name: 'Halcones del Barrio', logoUrl: null },
  rival: { name: 'Deportivo Ñuñoa', logoUrl: null },
  venue: 'Parque X',
  comuna: 'Ñuñoa',
  day: 'sábado 14 de noviembre',
  hour: '20:00',
}

const LOGO_A = 'https://cdn.example/a.png'
const LOGO_B = 'https://otro.example/b.png'

function withLogos(): CartelData {
  return { ...DATA, proponente: { ...DATA.proponente, logoUrl: LOGO_A }, rival: { ...DATA.rival, logoUrl: LOGO_B } }
}

describe('renderCartels (SCRUM-81)', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('AC-1: genera 1080×1350 y 1080×1920 con escudos, equipos, cancha, comuna, día, hora y marca', async () => {
    const { env, log } = makeCanvasEnv()
    const blobs = await renderCartels(DATA, env)

    expect(blobs.post.type).toBe('image/png')
    expect(await blobs.post.text()).toBe('png 1080x1350')
    expect(await blobs.story.text()).toBe('png 1080x1920')
    expect(log.sizes).toEqual([
      { width: 1080, height: 1350 },
      { width: 1080, height: 1920 },
    ])
    for (const text of ['FÉNIX', '¡SE JUEGA!', 'HD', 'DÑ', 'Halcones del Barrio', 'Deportivo Ñuñoa', 'Parque X', 'Ñuñoa', 'sábado 14 de noviembre', '20:00', 'CONFIRMADO']) {
      expect(log.texts).toContain(text)
    }
    // Sin logos no se carga ni se dibuja ninguna imagen.
    expect(log.loaded).toEqual([])
    expect(log.drawn).toEqual([])
  })

  it('SCRUM-198: con resultado dibuja el titular del ganador y el marcador en vez de "¡SE JUEGA!" y "vs"', async () => {
    const { env, log } = makeCanvasEnv()
    await renderCartels({ ...DATA, result: { proponente: 3, rival: 2 } }, env)
    for (const text of ['FÉNIX', '3 – 2', 'Halcones del Barrio', 'Deportivo Ñuñoa', 'CONFIRMADO', 'Parque X']) {
      expect(log.texts).toContain(text)
    }
    // El titular se achica o recorta para caber, pero siempre empieza por "GANÓ".
    expect(log.texts.some((text) => text.startsWith('GANÓ HALCONES'))).toBe(true)
    expect(log.texts).not.toContain('¡SE JUEGA!')
    expect(log.texts).not.toContain('vs')

    const draw = makeCanvasEnv()
    await renderCartels({ ...DATA, result: { proponente: 1, rival: 1 } }, draw.env)
    expect(draw.log.texts).toContain('EMPATE')
    expect(draw.log.texts).toContain('1 – 1')
  })

  it('AC-2: el cartel no dibuja ids, emails ni nombres de jugadores', async () => {
    const { env, log } = makeCanvasEnv()
    await renderCartels(DATA, env)
    expect(log.texts.join(' ')).not.toMatch(/@|m-1|team-|usr-|Ana/)
  })

  it('logo legible (con CORS): se dibuja en ambos formatos en vez de las iniciales', async () => {
    const a = fakeImage()
    const b = fakeImage(120, 300)
    const { env, log } = makeCanvasEnv({ images: { [LOGO_A]: a, [LOGO_B]: b } })
    await renderCartels(withLogos(), env)

    expect(log.loaded).toEqual([LOGO_A, LOGO_B])
    expect(log.drawn).toEqual([a, b, a, b])
    expect(log.texts).not.toContain('HD')
    expect(log.texts).not.toContain('DÑ')
  })

  it('AC-4: logo que falla al cargar → iniciales', async () => {
    const b = fakeImage()
    const { env, log } = makeCanvasEnv({ images: { [LOGO_B]: b } })
    await renderCartels(withLogos(), env)

    expect(log.texts).toContain('HD')
    expect(log.texts).not.toContain('DÑ')
    expect(log.drawn).toEqual([b, b])
  })

  it('AC-4: logo sin CORS (leerlo lanza SecurityError) → iniciales y la exportación no se rompe', async () => {
    const a = fakeImage()
    const { env, log } = makeCanvasEnv({ images: { [LOGO_A]: a }, tainted: new Set([a]) })
    const blobs = await renderCartels({ ...DATA, proponente: { ...DATA.proponente, logoUrl: LOGO_A } }, env)

    expect(log.drawn).toEqual([])
    expect(log.texts).toContain('HD')
    expect(await blobs.post.text()).toBe('png 1080x1350')
  })

  it('AC-4: logo sin tamaño (imagen rota) → iniciales', async () => {
    const empty = fakeImage(0, 0)
    const { env, log } = makeCanvasEnv({ images: { [LOGO_A]: empty } })
    await renderCartels({ ...DATA, proponente: { ...DATA.proponente, logoUrl: LOGO_A } }, env)
    expect(log.drawn).toEqual([])
    expect(log.texts).toContain('HD')
  })

  it('AC-4: si la exportación con logos queda contaminada, se repite con iniciales', async () => {
    const a = fakeImage()
    const { env, log } = makeCanvasEnv({ images: { [LOGO_A]: a }, taintOnExport: new Set([a]) })
    const blobs = await renderCartels({ ...DATA, proponente: { ...DATA.proponente, logoUrl: LOGO_A } }, env)

    expect(await blobs.post.text()).toBe('png 1080x1350')
    expect(await blobs.story.text()).toBe('png 1080x1920')
    // Cada formato: un intento con logo y otro con iniciales.
    expect(log.sizes).toHaveLength(4)
    expect(log.texts.filter((text) => text === 'HD')).toHaveLength(2)
  })

  it('sin logos, un fallo de exportación se propaga (el panel muestra el error)', async () => {
    const { env } = makeCanvasEnv({ exportAlwaysFails: true })
    await expect(renderCartels(DATA, env)).rejects.toThrow('Tainted')
  })

  it('exportación vacía o sin Canvas 2D → error', async () => {
    await expect(renderCartels(DATA, makeCanvasEnv({ nullBlob: true }).env)).rejects.toThrow('Exportación vacía')
    await expect(renderCartels(DATA, makeCanvasEnv({ nullContext: true }).env)).rejects.toThrow('Canvas 2D no disponible')
  })

  it('nombres largos: achica la fuente y, si no cabe, recorta con "…"', async () => {
    const long = 'Club Deportivo Social y Cultural Los Halcones Unidos del Barrio Alto'
    const { env, log } = makeCanvasEnv()
    await renderCartels({ ...DATA, proponente: { ...DATA.proponente, name: long } }, env)
    const drawnName = log.texts.find((text) => text.startsWith('Club Deportivo'))
    expect(drawnName).toMatch(/…$/)
    expect(drawnName?.length).toBeLessThan(long.length)
  })
})

describe('fitText', () => {
  function ctx() {
    const { env } = makeCanvasEnv()
    return env.createCanvas(10, 10).getContext('2d') as CanvasRenderingContext2D
  }

  it('cabe a tamaño máximo: sin cambios', () => {
    const c = ctx()
    expect(fitText(c, 'Leones', 400, 60, 30, 800, 'x')).toBe('Leones')
    expect(c.font).toBe('800 60px x')
  })

  it('cabe achicando: devuelve el texto completo con una fuente menor', () => {
    const c = ctx()
    // 14 caracteres × 0,6 × 40 px = 336 ≤ 340.
    expect(fitText(c, 'Halcones Barri', 340, 60, 30, 800, 'x')).toBe('Halcones Barri')
    expect(c.font).toBe('800 40px x')
  })

  it('ni un carácter cabe: deja la primera letra con "…"', () => {
    expect(fitText(ctx(), 'Leones', 1, 60, 30, 800, 'x')).toBe('L…')
  })
})

describe('readableLogo', () => {
  it('sin logo no carga nada', async () => {
    const { env, log } = makeCanvasEnv()
    expect(await readableLogo({ name: 'A', logoUrl: null }, env)).toBeNull()
    expect(await readableLogo({ name: 'A', logoUrl: '' }, env)).toBeNull()
    expect(log.loaded).toEqual([])
  })
})

describe('entorno de navegador', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    Reflect.deleteProperty(document, 'fonts')
  })

  class FakeImage {
    static last: FakeImage | null = null
    crossOrigin = ''
    src = ''
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    constructor() {
      FakeImage.last = this
    }
  }

  it('carga el logo con crossOrigin="anonymous"', async () => {
    vi.stubGlobal('Image', FakeImage)
    const promise = loadImageWithCors(LOGO_A)
    const img = FakeImage.last
    expect(img?.crossOrigin).toBe('anonymous')
    expect(img?.src).toBe(LOGO_A)
    img?.onload?.()
    await expect(promise).resolves.toBe(img)
  })

  it('rechaza si el logo falla o no responde', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('Image', FakeImage)
    const failed = loadImageWithCors(LOGO_A)
    FakeImage.last?.onerror?.()
    await expect(failed).rejects.toThrow('Logo no disponible')

    const slow = loadImageWithCors(LOGO_B)
    vi.advanceTimersByTime(5000)
    await expect(slow).rejects.toThrow('Logo sin respuesta')
  })

  it('crea el canvas con el tamaño pedido', () => {
    const canvas = browserCartelEnv.createCanvas(1080, 1350)
    expect(canvas.tagName).toBe('CANVAS')
    expect([canvas.width, canvas.height]).toEqual([1080, 1350])
  })

  it('espera las fuentes de la plantilla; si fallan o no existen, sigue', async () => {
    await expect(browserCartelEnv.fontsReady()).resolves.toBeUndefined()

    const load = vi.fn(() => Promise.resolve([]))
    Object.defineProperty(document, 'fonts', { value: { load }, configurable: true })
    await browserCartelEnv.fontsReady()
    expect(load).toHaveBeenCalledWith(expect.stringContaining('900 64px "Archivo Variable"'))
    expect(load).toHaveBeenCalledWith(expect.stringContaining('600 32px "Instrument Sans"'))

    Object.defineProperty(document, 'fonts', { value: { load: () => Promise.reject(new Error('x')) }, configurable: true })
    await expect(browserCartelEnv.fontsReady()).resolves.toBeUndefined()
  })
})
