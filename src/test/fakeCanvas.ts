import type { CartelEnv } from '../features/cartel/renderCartel'

/**
 * SCRUM-81 · canvas 2D falso para los tests del cartel (excluido de cobertura). Registra los
 * textos y las imágenes dibujadas; `measureText` aproxima el ancho por largo × tamaño de fuente.
 */
export interface FakeCanvasOptions {
  /** Imágenes que "no tienen CORS": leer píxeles tras dibujarlas lanza SecurityError. */
  tainted?: Set<unknown>
  /** `toBlob` lanza SecurityError si el canvas tiene alguna de estas imágenes dibujadas. */
  taintOnExport?: Set<unknown>
  /** `toBlob` siempre lanza (canvas contaminado sin logos: no debería pasar). */
  exportAlwaysFails?: boolean
  nullContext?: boolean
  nullBlob?: boolean
  images?: Record<string, unknown>
}

export interface FakeCanvasLog {
  texts: string[]
  /** Imágenes dibujadas en canvas de exportación (no en la sonda de 1×1). */
  drawn: unknown[]
  sizes: { width: number; height: number }[]
  loaded: string[]
}

export function fakeImage(width = 200, height = 100): HTMLImageElement {
  return { naturalWidth: width, naturalHeight: height } as HTMLImageElement
}

function fontSize(font: unknown): number {
  const match = /(\d+)px/.exec(String(font))
  return match ? Number(match[1]) : 10
}

export function makeCanvasEnv(options: FakeCanvasOptions = {}): { env: CartelEnv; log: FakeCanvasLog } {
  const log: FakeCanvasLog = { texts: [], drawn: [], sizes: [], loaded: [] }
  const env: CartelEnv = {
    fontsReady: () => Promise.resolve(),
    loadImage: (url) => {
      log.loaded.push(url)
      const image = options.images?.[url]
      return image ? Promise.resolve(image as HTMLImageElement) : Promise.reject(new Error('404'))
    },
    createCanvas: (width, height) => {
      const probe = width === 1 && height === 1
      if (!probe) {
        log.sizes.push({ width, height })
      }
      const drawnHere: unknown[] = []
      const state: Record<string | symbol, unknown> = { font: '10px sans-serif' }
      const ctx = new Proxy(state, {
        get(target, prop) {
          if (prop === 'fillText') {
            return (text: string) => {
              if (!probe) log.texts.push(text)
            }
          }
          if (prop === 'measureText') {
            return (text: string) => ({ width: text.length * fontSize(target.font) * 0.6 })
          }
          if (prop === 'drawImage') {
            return (image: unknown) => {
              drawnHere.push(image)
              if (!probe) log.drawn.push(image)
            }
          }
          if (prop === 'getImageData') {
            return () => {
              if (drawnHere.some((image) => options.tainted?.has(image))) {
                throw new DOMException('The canvas has been tainted', 'SecurityError')
              }
              return { data: new Uint8ClampedArray(4) }
            }
          }
          if (prop in target) {
            return target[prop]
          }
          return () => undefined
        },
        set(target, prop, value) {
          target[prop] = value
          return true
        },
      })
      return {
        width,
        height,
        getContext: () => (options.nullContext ? null : ctx),
        toBlob: (callback: BlobCallback, type?: string) => {
          if (options.exportAlwaysFails || drawnHere.some((image) => options.taintOnExport?.has(image))) {
            throw new DOMException('Tainted canvases may not be exported', 'SecurityError')
          }
          callback(options.nullBlob ? null : new Blob([`png ${width}x${height}`], { type }))
        },
      } as unknown as HTMLCanvasElement
    },
  }
  return { env, log }
}
