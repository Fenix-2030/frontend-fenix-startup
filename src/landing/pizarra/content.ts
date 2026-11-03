/**
 * SCRUM-67 · Copy y datos de ejemplo del hero "Pizarra" (SPEC SCRUM-65 §8),
 * compartidos por la versión animada y la estática para que nunca diverjan.
 * Incluye las correcciones de la auditoría: B1 (sin "fecha libre"), M4 (sin
 * cupo máximo "8/10"), M5 (sin rival con 0 comunas en común), L1 ("en Fénix")
 * y L3 (fecha relativa en vez de un día fijo que envejece).
 */

export interface SceneCopy {
  eyebrow: string
  title: string
  /** Parte final del título, en amarillo. */
  accent?: string
  body: string
}

export const SCENES: readonly SceneCopy[] = [
  {
    eyebrow: 'Fútbol y básquetbol amateur · Santiago',
    title: 'Arma tu equipo.',
    accent: 'Consigue partido.',
    body: 'Junta a tu equipo, encuentra cancha en tu comuna y propón amistosos a otros equipos. Sin perseguir a nadie por WhatsApp.',
  },
  {
    eyebrow: '02 — Encuentra rival cerca',
    title: 'Rivales que juegan en tus mismas comunas.',
    body: 'Nada de cruzar Santiago: ves equipos que juegan en tus comunas y cuántas comparten contigo.',
  },
  {
    eyebrow: '03 — Propón el partido',
    title: 'Tú propones día, hora y cancha. El otro capitán acepta.',
    body: 'Y tus jugadores ven en Fénix cuándo y dónde juegan, sin preguntar por el grupo.',
  },
  {
    eyebrow: '04 — Partido confirmado',
    title: 'Confirmado.',
    accent: 'Ahora solo falta jugar.',
    body: 'El capitán arma el partido en minutos. El jugador sabe cuándo, dónde y con quién juega.',
  },
]

export const NAV_LABELS = ['Equipo', 'Rival', 'Partido', 'Confirmado'] as const

export const STARTERS = ['MV', 'JP', 'CR', 'SA', 'TF'] as const
export const BENCH = ['NB', 'DL', 'IP'] as const
export const PLAYERS = STARTERS.length + BENCH.length

export const HOME_TEAM = { name: 'Halcones del Barrio', initials: 'HB', comuna: 'Providencia' }
export const AWAY_TEAM = { name: 'Deportivo Ñuñoa', initials: 'DÑ', comuna: 'Ñuñoa', players: 10 }

export interface Tile {
  name: string
  c: number
  r: number
  /** Comuna donde juega el equipo. */
  own?: boolean
  home?: boolean
}

/** Grilla 6×6 de comunas (columna, fila). */
export const TILES: readonly Tile[] = [
  { name: 'Renca', c: 1, r: 0 },
  { name: 'Indepen­dencia', c: 2, r: 0 },
  { name: 'Recoleta', c: 3, r: 0 },
  { name: 'Vitacura', c: 4, r: 0 },
  { name: 'Lo Barnechea', c: 5, r: 0 },
  { name: 'Pudahuel', c: 0, r: 1 },
  { name: 'Quinta Normal', c: 1, r: 1 },
  { name: 'Santiago', c: 2, r: 1 },
  { name: 'Providencia', c: 3, r: 1, own: true, home: true },
  { name: 'Las Condes', c: 4, r: 1 },
  { name: 'Maipú', c: 0, r: 2 },
  { name: 'Est. Central', c: 1, r: 2 },
  { name: 'San Miguel', c: 2, r: 2 },
  { name: 'Ñuñoa', c: 3, r: 2, own: true },
  { name: 'La Reina', c: 4, r: 2 },
  { name: 'Cerrillos', c: 1, r: 3 },
  { name: 'La Cisterna', c: 2, r: 3 },
  { name: 'Macul', c: 3, r: 3, own: true },
  { name: 'Peñalolén', c: 4, r: 3 },
  { name: 'La Granja', c: 2, r: 4 },
  { name: 'La Florida', c: 3, r: 4 },
  { name: 'Puente Alto', c: 3, r: 5 },
]

/** A3: en pantallas angostas el mapa se reduce a las 9 comunas alrededor del equipo. */
export const isCompactTile = (c: number, r: number) => c >= 2 && c <= 4 && r >= 1 && r <= 3

export interface Rival {
  name: string
  common: number
  c: number
  r: number
  /** El rival sugerido (destacado). */
  hl?: boolean
  labelLeft?: boolean
}

/** En orden de aparición; el destacado entra último. */
export const RIVALS: readonly Rival[] = [
  { name: 'Los Tigres de La Florida', common: 1, c: 3, r: 4 },
  { name: 'Peñalolén United', common: 1, c: 4, r: 3, labelLeft: true },
  { name: AWAY_TEAM.name, common: 2, c: 3, r: 2, hl: true },
]

/** Rivales para listas (el destacado primero). */
export const RIVALS_BY_RELEVANCE = [...RIVALS].sort((a, b) => b.common - a.common)

export const commonLabel = (n: number) => `${n} ${n === 1 ? 'comuna' : 'comunas'} en común`

export const MATCH_DETAILS = [
  { label: 'CANCHA', value: 'Parque Juan XXIII, Ñuñoa' },
  { label: 'DÍA', value: 'Este sábado' },
  { label: 'HORA', value: '20:00 hrs' },
] as const

/** SCRUM-84: "Saltar intro" lleva al cierre (la sección "Cómo funciona" ya no existe). */
export const SKIP_TARGET = '#empezar'
