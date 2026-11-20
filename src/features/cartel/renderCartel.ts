import { teamInitials } from '../desafios/versusText'
import { CARTEL_SIZES, cartelResultHeadline } from './cartelData'
import type { CartelData, CartelFormat, CartelTeam } from './cartelData'

/**
 * SCRUM-81 · dibujo del cartel "Cartel A · Pizarra" en un canvas nativo y exportación a PNG.
 * Sin dependencias: Canvas 2D. Riesgo CORS (SPEC §1): un logo que no se puede leer contamina
 * el canvas y rompe la exportación, así que cada logo se prueba antes de dibujarlo y, si no se
 * puede leer o falla, se dibujan las iniciales (AC-4).
 */

/** Tokens de la dirección A (SPEC §5): el canvas no lee variables CSS. */
const C = {
  carbon: '#2B2F33',
  carbonClaro: '#383D42',
  amarillo: '#F2C230',
  texto: '#F4F1EA',
  texto2: '#D5D0C6',
  tinta: '#1E2124',
  blanco: '#FFFFFF',
  hueso: '#E9E5DC',
} as const

const DISPLAY = '"Archivo Variable", Archivo, system-ui, sans-serif'
const BODY = '"Instrument Sans", system-ui, sans-serif'

const WIDTH = 1080
/** Alto de la plantilla 4:5; la historia centra el mismo bloque en 1920 px. */
const BASE_HEIGHT = 1350
const ESCUDO_W = 300
const ESCUDO_H = 360
const LOGO_TIMEOUT_MS = 5000

export interface CartelEnv {
  createCanvas(width: number, height: number): HTMLCanvasElement
  loadImage(url: string): Promise<HTMLImageElement>
  /** Espera las fuentes de la plantilla (sin ellas el canvas usa la del sistema). */
  fontsReady(): Promise<void>
}

export type CartelBlobs = Record<CartelFormat, Blob>

type Logos = { proponente: HTMLImageElement | null; rival: HTMLImageElement | null }

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d')
  if (ctx === null) {
    throw new Error('Canvas 2D no disponible')
  }
  return ctx
}

/** Carga con CORS anónimo; rechaza si falla o tarda demasiado. */
export function loadImageWithCors(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const timer = window.setTimeout(() => reject(new Error('Logo sin respuesta')), LOGO_TIMEOUT_MS)
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      window.clearTimeout(timer)
      resolve(img)
    }
    img.onerror = () => {
      window.clearTimeout(timer)
      reject(new Error('Logo no disponible'))
    }
    img.src = url
  })
}

async function loadTemplateFonts(): Promise<void> {
  const fonts = document.fonts as FontFaceSet | undefined
  if (fonts === undefined) {
    return
  }
  try {
    await Promise.all([fonts.load(`900 64px ${DISPLAY}`), fonts.load(`600 32px ${BODY}`)])
  } catch {
    // Sin fuentes el cartel igual se genera con las del sistema.
  }
}

export const browserCartelEnv: CartelEnv = {
  createCanvas(width, height) {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas
  },
  loadImage: loadImageWithCors,
  fontsReady: loadTemplateFonts,
}

/**
 * Logo legible o null (→ iniciales). Se dibuja en un canvas de 1×1 y se lee un píxel: si el
 * servidor no envía CORS, `getImageData` lanza `SecurityError` y el logo se descarta.
 */
export async function readableLogo(team: CartelTeam, env: CartelEnv): Promise<HTMLImageElement | null> {
  if (!team.logoUrl) {
    return null
  }
  try {
    const img = await env.loadImage(team.logoUrl)
    if (img.naturalWidth === 0 || img.naturalHeight === 0) {
      return null
    }
    const probe = context2d(env.createCanvas(1, 1))
    probe.drawImage(img, 0, 0, 1, 1)
    probe.getImageData(0, 0, 1, 1)
    return img
  } catch {
    return null
  }
}

function font(weight: number, size: number, family: string): string {
  return `${weight} ${size}px ${family}`
}

/** Achica la fuente hasta `minSize` y, si aún no cabe, recorta con "…". Devuelve el texto final. */
export function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxSize: number,
  minSize: number,
  weight: number,
  family: string,
): string {
  let size = maxSize
  ctx.font = font(weight, size, family)
  while (size > minSize && ctx.measureText(text).width > maxWidth) {
    size -= 2
    ctx.font = font(weight, size, family)
  }
  if (ctx.measureText(text).width <= maxWidth) {
    return text
  }
  let clipped = text
  while (clipped.length > 1 && ctx.measureText(`${clipped}…`).width > maxWidth) {
    clipped = clipped.slice(0, -1)
  }
  return `${clipped.trimEnd()}…`
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** Silueta del escudo de `versus.css` (esquinas superiores rectas, base en punta redondeada). */
function escudoPath(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  const w = ESCUDO_W
  const h = ESCUDO_H
  const r = 28
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h * 0.6)
  ctx.bezierCurveTo(x + w, y + h * 0.88, x + w * 0.74, y + h, x + w / 2, y + h)
  ctx.bezierCurveTo(x + w * 0.26, y + h, x, y + h * 0.88, x, y + h * 0.6)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function drawEscudo(
  ctx: CanvasRenderingContext2D,
  team: CartelTeam,
  logo: HTMLImageElement | null,
  centerX: number,
  top: number,
  fill: string,
): void {
  const x = centerX - ESCUDO_W / 2
  escudoPath(ctx, x, top)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.lineWidth = 8
  ctx.strokeStyle = C.tinta
  ctx.stroke()
  if (logo) {
    const box = ESCUDO_W * 0.7
    const scale = Math.min(box / logo.naturalWidth, box / logo.naturalHeight)
    const w = logo.naturalWidth * scale
    const h = logo.naturalHeight * scale
    ctx.drawImage(logo, centerX - w / 2, top + ESCUDO_H * 0.44 - h / 2, w, h)
  } else {
    ctx.fillStyle = C.tinta
    ctx.font = font(900, 120, DISPLAY)
    ctx.fillText(teamInitials(team.name), centerX, top + ESCUDO_H * 0.44)
  }
  ctx.fillStyle = C.texto
  const name = fitText(ctx, team.name, 400, 52, 30, 800, DISPLAY)
  ctx.fillText(name, centerX, top + ESCUDO_H + 48)
}

/** Dibuja la plantilla completa. `logos` null = solo iniciales. */
export function drawCartel(ctx: CanvasRenderingContext2D, data: CartelData, format: CartelFormat, logos: Logos): void {
  const { height } = CARTEL_SIZES[format]
  // La historia centra el bloque de la publicación: deja libres las zonas de la interfaz de historias.
  const oy = (height - BASE_HEIGHT) / 2

  ctx.fillStyle = C.carbon
  ctx.fillRect(0, 0, WIDTH, height)

  // Líneas de cancha, tenues.
  ctx.save()
  ctx.globalAlpha = 0.14
  ctx.strokeStyle = C.amarillo
  ctx.lineWidth = 6
  ctx.strokeRect(44, 44, WIDTH - 88, height - 88)
  ctx.beginPath()
  ctx.moveTo(44, height / 2)
  ctx.lineTo(WIDTH - 44, height / 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(WIDTH / 2, height / 2, 170, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()

  ctx.textBaseline = 'middle'

  // Marca.
  ctx.textAlign = 'left'
  ctx.fillStyle = C.amarillo
  ctx.font = font(900, 56, DISPLAY)
  ctx.fillText('FÉNIX', 96, oy + 120)
  ctx.textAlign = 'right'
  ctx.fillStyle = C.texto2
  ctx.font = font(600, 30, BODY)
  ctx.fillText('El Desafío', WIDTH - 96, oy + 120)

  // Titular.
  ctx.textAlign = 'center'
  ctx.fillStyle = C.texto
  const resultHeadline = cartelResultHeadline(data)
  if (resultHeadline === null) {
    ctx.font = font(900, 112, DISPLAY)
    ctx.fillText('¡SE JUEGA!', WIDTH / 2, oy + 236)
  } else {
    // SCRUM-198: cartel de resultado; el nombre del ganador se achica hasta caber.
    ctx.fillText(fitText(ctx, resultHeadline.toUpperCase(), WIDTH - 192, 112, 56, 900, DISPLAY), WIDTH / 2, oy + 236)
  }

  // Escudos y disco "vs".
  const escudoTop = oy + 310
  drawEscudo(ctx, data.proponente, logos.proponente, 270, escudoTop, C.blanco)
  drawEscudo(ctx, data.rival, logos.rival, 810, escudoTop, C.hueso)
  if (data.result === undefined) {
    ctx.beginPath()
    ctx.arc(WIDTH / 2, escudoTop + ESCUDO_H * 0.44, 70, 0, Math.PI * 2)
    ctx.fillStyle = C.amarillo
    ctx.fill()
    ctx.fillStyle = C.tinta
    ctx.font = font(900, 64, DISPLAY)
    ctx.fillText('vs', WIDTH / 2, escudoTop + ESCUDO_H * 0.44)
  } else {
    // Marcador entre los escudos (220 px libres), en el orden de los equipos.
    ctx.fillStyle = C.amarillo
    const score = `${data.result.proponente} – ${data.result.rival}`
    ctx.fillText(fitText(ctx, score, 220, 104, 48, 900, DISPLAY), WIDTH / 2, escudoTop + ESCUDO_H * 0.44)
  }

  // Sello.
  const stampY = oy + 814
  ctx.save()
  ctx.translate(WIDTH / 2, stampY)
  ctx.rotate(-0.05)
  roundedRect(ctx, -190, -40, 380, 80, 10)
  ctx.fillStyle = C.amarillo
  ctx.fill()
  ctx.lineWidth = 6
  ctx.strokeStyle = C.tinta
  ctx.stroke()
  ctx.fillStyle = C.tinta
  ctx.font = font(900, 46, DISPLAY)
  ctx.fillText('CONFIRMADO', 0, 2)
  ctx.restore()

  // Datos del partido.
  const cardTop = oy + 880
  roundedRect(ctx, 80, cardTop, WIDTH - 160, 330, 28)
  ctx.fillStyle = C.carbonClaro
  ctx.fill()
  const rows: [string, string][] = [
    ['CANCHA', data.venue],
    ['COMUNA', data.comuna],
    ['DÍA', data.day],
    ['HORA', data.hour],
  ]
  rows.forEach(([label, value], index) => {
    const y = cardTop + 56 + index * 74
    ctx.textAlign = 'left'
    ctx.fillStyle = C.texto2
    ctx.font = font(600, 28, BODY)
    ctx.fillText(label, 124, y)
    ctx.textAlign = 'right'
    ctx.fillStyle = index === 3 ? C.amarillo : C.texto
    const text = fitText(ctx, value, 680, 44, 28, 800, DISPLAY)
    ctx.fillText(text, WIDTH - 124, y)
  })

  // Pie.
  ctx.textAlign = 'center'
  ctx.fillStyle = C.texto2
  ctx.font = font(600, 30, BODY)
  ctx.fillText('Arma tu próximo partido en Fénix', WIDTH / 2, oy + 1270)
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Exportación vacía'))), 'image/png')
    } catch (error) {
      // SecurityError: canvas contaminado.
      reject(error as Error)
    }
  })
}

async function exportFormat(data: CartelData, format: CartelFormat, logos: Logos, env: CartelEnv): Promise<Blob> {
  const { width, height } = CARTEL_SIZES[format]
  const canvas = env.createCanvas(width, height)
  drawCartel(context2d(canvas), data, format, logos)
  return canvasToBlob(canvas)
}

/**
 * Genera los dos formatos. Los logos se cargan una sola vez. Si la exportación con logos falla
 * (canvas contaminado pese a la prueba), se repite con iniciales: nunca se rompe por un logo.
 */
export async function renderCartels(data: CartelData, env: CartelEnv = browserCartelEnv): Promise<CartelBlobs> {
  await env.fontsReady()
  const [proponente, rival] = await Promise.all([readableLogo(data.proponente, env), readableLogo(data.rival, env)])
  const logos: Logos = { proponente, rival }
  const hasLogos = proponente !== null || rival !== null
  const render = async (format: CartelFormat): Promise<Blob> => {
    try {
      return await exportFormat(data, format, logos, env)
    } catch (error) {
      if (!hasLogos) {
        throw error
      }
      return exportFormat(data, format, { proponente: null, rival: null }, env)
    }
  }
  return { post: await render('post'), story: await render('story') }
}
