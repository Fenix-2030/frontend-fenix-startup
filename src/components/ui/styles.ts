/**
 * Clases compartidas del design system "Multicancha" (SCRUM-49). Viven en un
 * módulo .ts para poder aplicarlas también a <Link> sin envolverlo.
 * Todos los colores salen de los tokens de `@theme` (src/styles/index.css).
 */

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'dangerSolid' | 'quiet' | 'link'
export type ButtonSize = 'md' | 'lg' | 'sm'

const BUTTON_BASE =
  'inline-flex items-center justify-center gap-2 rounded-cancha text-center leading-tight transition-colors disabled:cursor-not-allowed disabled:opacity-60'

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-cancha font-extrabold estirado text-white hover:bg-cancha-oscuro',
  secondary: 'border-2 border-cancha bg-superficie font-bold text-cancha hover:bg-losa',
  danger: 'border-2 border-cono bg-superficie font-bold text-cono-texto hover:bg-losa',
  dangerSolid: 'bg-cono font-extrabold estirado text-white hover:bg-cono-texto',
  quiet: 'border-2 border-borde bg-superficie font-bold text-asfalto hover:border-tiza',
  link: 'font-semibold text-cancha underline decoration-2 underline-offset-4 hover:text-cancha-oscuro',
}

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-11 px-3 text-sm',
  md: 'min-h-11 px-4 text-base',
  lg: 'min-h-14 px-5 text-lg',
}

export function buttonClass(
  variant: ButtonVariant = 'primary',
  { size = 'md', block = false }: { size?: ButtonSize; block?: boolean } = {},
): string {
  const sizing = variant === 'link' ? 'min-h-11 px-1 text-base' : BUTTON_SIZES[size]
  return `${BUTTON_BASE} ${BUTTON_VARIANTS[variant]} ${sizing}${block ? ' w-full' : ''}`
}

/** Card "pintada": blanca, radio 6px y sombra seca de 2px (sin difusa). */
export const CARD_CLASS = 'rounded-cancha bg-superficie shadow-pintada'

/** Inputs/selects: borde tiza (≥3:1 contra blanco para identificar el control). */
export const INPUT_CLASS =
  'h-11 w-full min-w-0 rounded-cancha border border-tiza bg-superficie px-3 text-base text-asfalto placeholder:text-tiza disabled:cursor-not-allowed disabled:bg-losa disabled:text-tiza aria-[invalid=true]:border-2 aria-[invalid=true]:border-cono'

export const TEXTAREA_CLASS =
  'min-h-24 w-full min-w-0 rounded-cancha border border-tiza bg-superficie px-3 py-2 text-base text-asfalto placeholder:text-tiza disabled:cursor-not-allowed disabled:bg-losa disabled:text-tiza aria-[invalid=true]:border-2 aria-[invalid=true]:border-cono'

export const LABEL_CLASS = 'block text-sm font-semibold text-asfalto'
export const HINT_CLASS = 'text-sm text-tiza'
export const FIELD_ERROR_CLASS = 'text-sm font-semibold text-cono-texto'

export type ChipTone = 'neutral' | 'outline' | 'cancha' | 'linea' | 'pasto' | 'cono' | 'tiza' | 'asfalto'

const CHIP_TONES: Record<ChipTone, string> = {
  neutral: 'bg-losa text-asfalto',
  outline: 'border border-tiza bg-superficie text-asfalto',
  cancha: 'bg-cancha text-white',
  linea: 'bg-linea text-asfalto',
  pasto: 'bg-pasto text-white',
  cono: 'bg-cono text-white',
  tiza: 'bg-tiza text-white',
  asfalto: 'bg-asfalto text-white',
}

/** Chips/badges: píldoras con texto siempre (nunca solo color). */
export function chipClass(tone: ChipTone = 'neutral'): string {
  return `inline-flex max-w-full items-center rounded-full px-2.5 py-0.5 text-sm font-semibold ${CHIP_TONES[tone]}`
}

/**
 * Opción de radio con forma de card (equipo, rival, cancha): el ::after del
 * label cubre la card; seleccionada = borde cancha de 2px; foco = outline cancha.
 */
export const RADIO_CARD_CLASS =
  'relative flex gap-3 rounded-cancha border-2 border-borde bg-superficie p-3 hover:border-tiza has-[:checked]:border-cancha has-[:checked]:shadow-pintada has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-cancha'

export const RADIO_INPUT_CLASS = 'relative z-10 h-5 w-5 shrink-0 accent-cancha focus:outline-none'

/** Ancho del contenido de las pantallas de lista y detalle. */
export const PAGE_WIDTH = {
  auth: 'max-w-md',
  /** Formularios de una columna: 480px de contenido con el padding de sm. */
  form: 'max-w-[528px]',
  narrow: 'max-w-xl',
  medium: 'max-w-3xl',
  wide: 'max-w-5xl',
} as const

export type PageWidth = keyof typeof PAGE_WIDTH
