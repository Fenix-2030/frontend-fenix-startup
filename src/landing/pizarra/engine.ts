/**
 * SCRUM-67 · Motor del hero "Pizarra": port tipado de `fenix-engine.js`
 * (Claude Design, SCRUM-66). Misma lógica y constantes que el SPEC de SCRUM-65,
 * con las correcciones de la auditoría UX:
 *  - A1: el cursor nativo nunca se oculta; la pelota acompaña solo sobre la
 *    cancha y se apaga con `pointer: coarse` y `forced-colors: active`; los
 *    imanes de los CTA mueven solo la cara del botón, ≤ 6 px.
 *  - A2: no pide permiso de orientación; usa la inclinación solo si llega.
 *  - A3: < 760 px rivales en lista bajo el mapa; reserva nav y barra.
 *  - SCRUM-204: la escena 2 muestra las comunas con su forma real (`geo`/`shape`) en vez de fichas.
 *  - B3/B4: los textos de las 4 escenas quedan siempre en el árbol de
 *    accesibilidad (sin `visibility:hidden`); los CTA invisibles quedan `inert`.
 *  - M1: el loop duerme cuando nada cambia, fuera de vista y con la pestaña
 *    oculta; el rect de la cancha se calcula sin leer el DOM.
 *  - M2: el vaivén de fichas y el anillo del rival se detienen solos.
 *  - M3: el sello queda sobre las tarjetas sin tapar el nombre del rival.
 *  - M6: paradas del nav al final de cada escena.
 *
 * El marcado lo pone React (HeroPizarra); el motor solo escribe estilos
 * inline (transform/opacity) en los nodos `data-fx`.
 */

export type Sport = 'futbol' | 'basket'
type Pt = [number, number]

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a))
export const ease = {
  out: (t: number) => 1 - Math.pow(1 - t, 3),
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  back: (t: number) => {
    const c = 1.5
    return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2)
  },
  expo: (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
}
const bump = (t: number) => Math.sin(clamp(t) * Math.PI)

const TAU = Math.PI * 2
const DEG = Math.PI / 180

const sub = (a: Pt, b: Pt, st = 16): Pt[] => {
  const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / st))
  const o: Pt[] = []
  for (let i = 0; i <= n; i++) o.push([lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n)])
  return o
}
const poly = (pts: Pt[], closed = false): Pt[] => {
  const P = closed ? pts.concat([pts[0]]) : pts
  let o: Pt[] = []
  for (let i = 0; i < P.length - 1; i++) {
    const s = sub(P[i], P[i + 1])
    if (i) s.shift()
    o = o.concat(s)
  }
  return o
}
const rect = (a: number, b: number, c: number, d: number) =>
  poly(
    [
      [a, b],
      [c, b],
      [c, d],
      [a, d],
    ],
    true,
  )
const arc = (cx: number, cy: number, r: number, a0: number, a1: number): Pt[] => {
  const n = Math.max(10, Math.ceil((Math.abs(a1 - a0) * r) / 12))
  const o: Pt[] = []
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n)
    o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  return o
}
const mir = (l: Pt[]): Pt[] => l.map((p) => [1000 - p[0], p[1]])

/** Líneas de la cancha en coordenadas 1000×600, subdivididas para la malla. */
export function linesFor(s: Sport): Pt[][] {
  const L: Pt[][] = [rect(30, 30, 970, 570), sub([500, 30], [500, 570])]
  const both = (l: Pt[]) => {
    L.push(l, mir(l))
  }
  if (s === 'futbol') {
    L.push(arc(500, 300, 80, 0, TAU))
    both(
      poly([
        [30, 170],
        [170, 170],
        [170, 430],
        [30, 430],
      ]),
    )
    both(
      poly([
        [30, 255],
        [12, 255],
        [12, 345],
        [30, 345],
      ]),
    )
    both(arc(125, 300, 5, 0, TAU))
  } else {
    L.push(arc(500, 300, 70, 0, TAU))
    both(
      poly([
        [30, 225],
        [215, 225],
        [215, 375],
        [30, 375],
      ]),
    )
    both(arc(215, 300, 60, 0, TAU))
    const a = arc(75, 300, 250, -72 * DEG, 72 * DEG)
    const f = a[0]
    const e = a[a.length - 1]
    both(sub([30, f[1]], f).concat(a.slice(1), sub(e, [30, e[1]]).slice(1)))
    both(arc(60, 300, 9, 0, TAU))
    both(sub([45, 272], [45, 328]))
  }
  return L
}

export const FORMS: Record<Sport, Pt[]> = {
  futbol: [
    [330, 150],
    [95, 300],
    [225, 300],
    [330, 450],
    [430, 300],
  ],
  basket: [
    [390, 300],
    [305, 135],
    [305, 465],
    [185, 210],
    [165, 400],
  ],
}
/** Ventanas de texto por escena (entrada, salida). */
export const WINDOWS: readonly Pt[] = [
  [-1, 0.2],
  [0.24, 0.48],
  [0.52, 0.74],
  [0.78, 2],
]
/** Relleno de la barra de progreso de cada escena. */
export const NAV_WINDOWS: readonly Pt[] = [
  [0, 0.2],
  [0.24, 0.48],
  [0.52, 0.74],
  [0.78, 0.98],
]
/** M6: cada parada cae cuando la animación de su escena ya terminó. */
export const STOPS = [0, 0.495, 0.79, 1] as const

/** SCRUM-84: desde este progreso "Saltar intro" se oculta (UX #9). */
export const SKIP_OFF_AT = 0.9
/** A3: bajo este ancho el texto va arriba y el mapa se simplifica. */
export const COMPACT_MAX = 760
/**
 * SCRUM-98 (AC-2): alto mínimo de la ilustración en compacto (cancha de 60 px + banca con fichas
 * de 32 px). Si sobre el nav y la barra fija queda menos, la ilustración no se muestra: antes se
 * forzaba a 160 px y la banca quedaba encima del nav (320×568, o con el banner de cookies abierto).
 */
export const ART_MIN_H = 60 + 32 * 1.75
/** A1: amplitud máxima del imán de los CTA. */
export const MAGNET_MAX = 6

export const sceneAt = (p: number) => (p < 0.22 ? 0 : p < 0.5 ? 1 : p < 0.75 ? 2 : 3)

/** Opacidad y desplazamiento del texto de la escena `s` en el progreso `p`. */
export function capState(s: number, p: number) {
  const w = WINDOWS[s]
  const i = s === 0 ? 1 : ease.out(seg(p, w[0] - 0.035, w[0] + 0.005))
  const out = ease.inOut(seg(p, w[1], w[1] + 0.035))
  return { opacity: i * (1 - out), y: (1 - i) * 28 - out * 28 }
}

/**
 * SCRUM-86 (AC-1): escena que recibe el puntero en `p`, o `null` si ninguna se ve.
 * Solo una a la vez y solo con opacidad ≥ 0,5 (el mismo umbral del `inert` de B4). En un cruce
 * la escena que sale la conserva mientras se ve: así un toque en su CTA visible no cae en la
 * escena que entra, que va encima en el grid aunque aún esté casi transparente.
 */
export function liveScene(p: number): number | null {
  for (let s = 0; s < WINDOWS.length; s++) if (capState(s, p).opacity >= 0.5) return s
  return null
}

/**
 * SCRUM-105: el CTA de una escena que ya está saliendo (pasó el fin de su ventana) y perdió el
 * puntero deja de verse en ese mismo punto. Antes quedaba a la vista con opacidad < 0,5 sin
 * recibir el toque.
 * SCRUM-154: lo mismo a la entrada: el CTA de la escena que entra no se ve hasta que su escena es
 * `liveScene`. Regla única: el CTA solo se ve en la escena que tiene el puntero. Los textos
 * (`capState`), las ventanas y el umbral 0,5 de `liveScene` no cambian.
 */
export function ctaHidden(s: number, p: number, live: number | null = liveScene(p)): boolean {
  return s !== live
}

/** Opacidad efectiva de los CTA de la escena `s` (la del texto, o 0 si no tiene el puntero). */
export const ctaOpacity = (s: number, p: number) => (ctaHidden(s, p) ? 0 : capState(s, p).opacity)

/** Opacidad del párrafo + CTA finales (escena 4). */
export const lateOpacity = (p: number) => ease.out(seg(p, 0.86, 0.93))

export interface EngineOptions {
  sport?: Sport
  /** Intensidad de la malla de líneas, 0–2. */
  mesh?: number
  lineWidth?: number
  /** Progreso crudo del scroll del track, en [0,1], en cada frame. */
  onProgress?: (p: number) => void
}

export interface EngineHandle {
  setSport(s: Sport): void
  layout(): void
  destroy(): void
}

interface Axis {
  x: number
  v: number
}
const axis = (x = 0): Axis => ({ x, v: 0 })
function spring(a: Axis, target: number, K: number, C: number, dt: number) {
  a.v += (K * (target - a.x) - C * a.v) * dt
  a.x += a.v * dt
}

interface Group {
  g: SVGGElement
  raw: Pt[][]
  paths: SVGPathElement[]
  flat: boolean
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}

interface Layout {
  a: Box
  H: number
  compact: boolean
  cs: number
  port: boolean
  VW: number
  VH: number
  fw: number
  fh: number
  fc: { x: number; y: number }
  bench5: Pt[]
  /** Tamaño final de la cancha en el zoom de la escena 2 (el de "tu comuna"). */
  tile: number
  home: { x: number; y: number }
  pins: { x: number; y: number }[]
  cw: number
  ch: number
  vr: number
  stw: number
  sth: number
  counterFits: boolean
  /** Borde superior de las tarjetas (escenas 3–4) y centro del vs. */
  cardTop: number
  vsY: number
  magnets: { x: number; y: number; w: number; h: number }[]
}

const NS = 'http://www.w3.org/2000/svg'
const tr3 = (x: number, y: number) => `translate3d(${x}px,${y}px,0)`

function mediaMatches(q: string): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(q).matches
}

/** Posición de `el` relativa a `ancestor`, sin transforms (no fuerza estilos intermedios). */
function offsetIn(el: HTMLElement, ancestor: HTMLElement) {
  let x = 0
  let y = 0
  let n: HTMLElement | null = el
  while (n && n !== ancestor) {
    x += n.offsetLeft
    y += n.offsetTop
    const next = n.offsetParent as HTMLElement | null
    if (!next || !ancestor.contains(next)) break
    n = next
  }
  return { x, y }
}

export function mount(root: HTMLElement, opts: EngineOptions = {}): EngineHandle {
  const o = { sport: 'futbol' as Sport, mesh: 1, lineWidth: 2.5, ...opts }
  const q = (s: string) => root.querySelector<HTMLElement>(`[data-fx="${s}"]`)
  const qa = (s: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-fx="${s}"]`))
  const track = q('track')
  const stage = q('stage')
  const area = q('area')
  const field = q('field')
  const svg = root.querySelector<SVGSVGElement>('[data-fx="svg"]')
  const text = q('text')
  if (!track || !stage || !area || !field || !svg || !text) return { setSport() {}, layout() {}, destroy() {} }
  // Referencias ya verificadas (las funciones internas no heredan el narrowing).
  const trk: HTMLElement = track
  const fld: HTMLElement = field
  const stg: HTMLElement = stage

  const map = q('map')
  const chips = qa('chip')
  const slots = qa('slot')
  const caps = qa('cap')
  const progs = qa('prog')
  // SCRUM-204: mapa de comunas reales (svg con un `shape` por comuna).
  const geo = root.querySelector<SVGSVGElement>('[data-fx="geo"]')
  const shapes = Array.from(root.querySelectorAll<SVGGElement>('[data-fx="shape"]'))
  const shapePath = shapes.map((el) => el.querySelector('path'))
  const shapeText = shapes.map((el) => el.querySelector('text'))
  const num = (el: HTMLElement | SVGElement, k: string) => Number(el.dataset[k])
  const homeShape = shapes.find((el) => el.dataset.home) ?? shapes[0]
  // Distancia de cada comuna a "tu comuna", en pasos de 150 unidades del viewBox (orden de entrada).
  const shapeD = homeShape
    ? shapes.map((el) => Math.hypot(num(el, 'x') - num(homeShape, 'x'), num(el, 'y') - num(homeShape, 'y')) / 150)
    : []
  const pins = qa('pin')
  const rivalRows = qa('rival')
  const details = qa('detail')
  const minis = qa('mini')
  const magnets = qa('magnet')
  const trail = qa('trail')
  const lates = qa('late')
  const ctaRows = qa('ctas').map((el) => ({
    el,
    cap: Number(el.closest<HTMLElement>('[data-fx="cap"]')?.dataset.s ?? 0),
    late: !!el.closest('[data-fx="late"]'),
    inert: el.hasAttribute('inert'),
    hidden: false,
  }))
  const one = (k: string) => q(k)
  const $ = {
    count: one('count'),
    counter: one('counter'),
    cardA: one('card-a'),
    cardB: one('card-b'),
    vsdisc: one('vsdisc'),
    fieldVs: one('field-vs'),
    pulse: one('pulse'),
    details: one('details'),
    stamp: one('stamp'),
    link: root.querySelector<SVGLineElement>('[data-fx="link"]'),
    home: one('home'),
    ball: one('ball'),
    ballFutbol: one('ball-futbol'),
    ballBasket: one('ball-basket'),
    pending: one('pending'),
    ok: one('ok'),
    sent: one('sent'),
    done: one('done'),
    ring: one('ring'),
    rivals: one('rivals'),
    nav: one('nav'),
    dock: one('dock'),
    headCta: one('head-cta'),
  }
  // SCRUM-84: "Saltar intro" (cabecera y barra) se apaga al final del recorrido.
  const skips = qa('skip')
  const chipIn = chips.map((c) => c.querySelector<HTMLElement>('[data-fx="chip-in"]'))
  const chipEye = chips.map((c) => c.querySelector<HTMLElement>('[data-fx="chip-eye"]'))
  const pinDot = pins.map((el) => el.querySelector<HTMLElement>('[data-fx="pin-dot"]'))
  const pinLabel = pins.map((el) => el.querySelector<HTMLElement>('[data-fx="pin-label"]'))

  // A1: la pelota es un adorno de mouse; nunca en touch ni en alto contraste.
  const ballAllowed = !mediaMatches('(pointer: coarse)') && !mediaMatches('(forced-colors: active)')

  let sport: Sport = o.sport === 'basket' ? 'basket' : 'futbol'
  let prev: Sport | null = null
  let sportAt = -1e9
  let L: Layout | null = null
  let P = 0
  let headCtaOff = true
  let skipsOff = false
  let raf = 0
  let running = false
  let dead = false
  let visible = true
  let awakeUntil = 0
  const t0 = performance.now()
  let last = t0
  let lastActivity = t0
  let hopAt = -1e9
  let hopped = false
  let ringAt = -1
  let tilt: { x: number; y: number } | null = null
  let lastCount = ''
  let lastScene = -1
  const capPE: string[] = caps.map(() => '')

  const G = {} as Record<Sport, Group>
  ;(['futbol', 'basket'] as const).forEach((s) => {
    const g = document.createElementNS(NS, 'g')
    g.setAttribute('fill', 'none')
    g.setAttribute('stroke', 'currentColor')
    g.setAttribute('stroke-linecap', 'round')
    g.setAttribute('stroke-linejoin', 'round')
    g.style.strokeDasharray = '1 1'
    g.style.strokeDashoffset = '1'
    svg.insertBefore(g, svg.firstChild)
    G[s] = { g, raw: [], paths: [], flat: false }
  })

  function build(port: boolean) {
    ;(['futbol', 'basket'] as const).forEach((s) => {
      const R = G[s]
      R.g.replaceChildren()
      R.flat = false
      R.raw = linesFor(s).map((l) => (port ? l.map((p): Pt => [p[1], p[0]]) : l))
      R.paths = R.raw.map(() => {
        const pa = document.createElementNS(NS, 'path')
        pa.setAttribute('pathLength', '1')
        R.g.appendChild(pa)
        return pa
      })
    })
  }

  /** Malla: atracción gaussiana hacia (cx,cy). Con amplitud ~0 se dibuja una vez y no se toca más. */
  function drawGroup(R: Group, cx: number, cy: number, amt: number, rad: number) {
    const flat = amt < 0.002
    if (flat && R.flat) return
    R.flat = flat
    for (let j = 0; j < R.raw.length; j++) {
      const pts = R.raw[j]
      let d = ''
      for (let i = 0; i < pts.length; i++) {
        let x = pts[i][0]
        let y = pts[i][1]
        if (!flat) {
          const dx = cx - x
          const dy = cy - y
          const f = amt * Math.exp(-(dx * dx + dy * dy) / (2 * rad * rad))
          x += dx * f
          y += dy * f
        }
        d += (i ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1)
      }
      R.paths[j].setAttribute('d', d)
    }
  }

  const CS = chips.map(() => ({ x: axis(), y: axis(), px: axis(), py: axis(), ang: 0, ok: false }))
  const ptr = { x: window.innerWidth / 2, y: window.innerHeight / 2, mouse: false, inside: false, touchAt: -1e9 }
  const mc = { x: axis(500), y: axis(300), a: axis() }
  const ball = { x: axis(ptr.x), y: axis(ptr.y), rot: 0, o: 0 }
  const tr = trail.map(() => ({ x: ptr.x, y: ptr.y }))
  const mag = magnets.map(() => ({ x: 0, y: 0 }))

  function layout() {
    if (dead || !stage || !area || !field || !svg || !text) return
    const sr = stage.getBoundingClientRect()
    const W = sr.width
    const H = sr.height
    const compact = W < COMPACT_MAX
    if (compact) stage.dataset.compact = ''
    else delete stage.dataset.compact
    const navH = $.nav ? $.nav.offsetHeight : 64
    const dockH = compact && $.dock ? $.dock.offsetHeight : 0
    // SCRUM-98 (AC-1): con el banner de cookies abierto el stage se acorta y, en teléfonos bajos
    // (320×568), el texto ya no cabe sobre el nav. Se recorta por niveles —1: sin eyebrow, 2: sin
    // párrafo— solo visualmente (siguen en el árbol de accesibilidad, B3). Se decide desde cero en
    // cada layout; el texto no es observado, así que no hay bucle con el ResizeObserver del stage.
    delete stage.dataset.squeeze
    let t = text.getBoundingClientRect()
    for (let level = 1; compact && level <= 2 && t.bottom - sr.top > H - navH - dockH; level++) {
      stage.dataset.squeeze = String(level)
      t = text.getBoundingClientRect()
    }
    let a: Box
    let noArt = false
    if (!compact) {
      const x = t.right - sr.left + 12
      a = { x, y: 76, w: Math.max(200, W - x - Math.min(56, W * 0.04)), h: Math.max(160, H - 64 - navH - 20) }
    } else {
      const y = t.bottom - sr.top + 12
      const room = H - y - navH - dockH - 8
      // SCRUM-98 (AC-2): el área nunca invade el nav ni la barra fija; si no cabe, se oculta.
      a = { x: 14, y, w: W - 28, h: room >= ART_MIN_H ? room : ART_MIN_H }
      noArt = room < ART_MIN_H
    }
    if (noArt) stage.dataset.noart = ''
    else delete stage.dataset.noart
    Object.assign(area.style, { left: a.x + 'px', top: a.y + 'px', width: a.w + 'px', height: a.h + 'px' })
    // A3: con poco alto la ilustración se simplifica (tarjetas sin avatares, sin fila de detalles).
    const tight = compact && a.h < 300
    if (tight) stage.dataset.tight = ''
    else delete stage.dataset.tight

    let cs = Math.round(clamp(Math.min(a.w, a.h) * 0.095, 32, 54))
    const bench = cs * 1.75
    const bh = Math.max(60, a.h - bench)
    const sL = Math.min(a.w / 1000, bh / 600)
    const sP = Math.min(a.w / 600, bh / 1000)
    const port = sP > sL * 1.1
    const s = port ? sP : sL
    const VW = port ? 600 : 1000
    const VH = port ? 1000 : 600
    const fw = VW * s
    const fh = VH * s
    const fl = (a.w - fw) / 2
    const ft = Math.max(0, (bh - fh) / 2)
    Object.assign(field.style, { left: fl + 'px', top: ft + 'px', width: fw + 'px', height: fh + 'px' })
    cs = Math.round(clamp(Math.min(cs, Math.min(fw, fh) * 0.17), 26, 54))
    svg.setAttribute('viewBox', `0 0 ${VW} ${VH}`)
    if (!L || L.port !== port) build(port)
    else {
      G.futbol.flat = false
      G.basket.flat = false
    }
    G.futbol.g.setAttribute('stroke-width', String(o.lineWidth / s))
    G.basket.g.setAttribute('stroke-width', String(o.lineWidth / s))
    chips.concat(slots).forEach((c) => {
      c.style.width = c.style.height = cs + 'px'
      c.style.fontSize = Math.round(cs * 0.36) + 'px'
    })
    const by = fh + bench * 0.52
    const bench5 = [0, 1, 2, 3, 4].map((j): Pt => [fw - cs * 0.55 - (4 - j) * cs * 1.1, by])
    let counterFits = true
    if ($.counter) {
      // La ficha mide cs (radio .5): .5 de margen extra para que "NB" (con su escala/imán) no tape "jugadores".
      const cx = bench5[0][0] - cs * 1.0 - $.counter.offsetWidth
      // A3: si el contador no cabe junto a la banca, no se muestra (antes quedaba cortado).
      counterFits = fl + cx >= 0
      $.counter.style.transform = tr3(cx, by - $.counter.offsetHeight / 2)
    }

    // SCRUM-204: mapa de comunas reales, escalado al área (en compacto, sobre la lista de rivales).
    const mapH = compact ? Math.max(90, a.h - ($.rivals ? $.rivals.offsetHeight : 0) - 10) : a.h
    let home = { x: a.w / 2, y: mapH / 2 }
    let tile = cs
    let pinPos = pins.map(() => home)
    if (geo && homeShape) {
      const GW = num(geo, 'w')
      const GH = num(geo, 'h')
      const gh = Math.min(mapH, (a.w * GH) / GW)
      const k = gh / GH
      const gw = GW * k
      const ox = Math.max(0, (a.w - gw) / 2 - gw * 0.05)
      const oy = (mapH - gh) / 2
      const fpx = clamp(gh * 0.021, 9, 13)
      Object.assign(geo.style, {
        left: ox + 'px',
        top: oy + 'px',
        width: gw + 'px',
        height: gh + 'px',
        fontSize: fpx / k + 'px',
        strokeWidth: String(1.5 / k),
      })
      const hs = num(homeShape, 's')
      home = { x: ox + num(homeShape, 'x') * k, y: oy + (num(homeShape, 'y') - Math.min(30, hs * 0.3)) * k }
      tile = hs * k
      // El nombre de una comuna se oculta si no cabe en ella.
      shapes.forEach((el, i) => {
        const tx = shapeText[i]
        if (tx) tx.style.display = num(el, 's') * k >= fpx * (2.3 + 0.34 * num(el, 'n')) ? '' : 'none'
      })
      pinPos = pins.map((el) => ({ x: ox + num(el, 'gx') * k, y: oy + num(el, 'gy') * k }))
    }
    const hlIdx = Math.max(
      0,
      pins.findIndex((el) => el.hasAttribute('data-hl')),
    )
    if ($.link && pinPos[hlIdx]) {
      $.link.setAttribute('x1', String(home.x))
      $.link.setAttribute('y1', String(home.y))
      $.link.setAttribute('x2', String(pinPos[hlIdx].x))
      $.link.setAttribute('y2', String(pinPos[hlIdx].y))
    }
    if ($.home) $.home.style.transform = tr3(home.x, home.y)

    const cw = Math.round(Math.min(260, a.w * 0.44))
    ;[$.cardA, $.cardB].forEach((c) => {
      if (c) c.style.width = cw + 'px'
    })
    const ch = Math.max($.cardA ? $.cardA.offsetHeight : 0, $.cardB ? $.cardB.offsetHeight : 0) || 160
    const vr = Math.round(clamp(cw * 0.19, 22, 40))
    ;[$.vsdisc, $.pulse].forEach((e) => {
      if (e) e.style.width = e.style.height = vr * 2 + 'px'
    })
    if ($.vsdisc) $.vsdisc.style.fontSize = Math.round(vr * 0.78) + 'px'
    if ($.details) $.details.style.width = a.w + 'px'
    const sth = $.stamp ? $.stamp.offsetHeight : 0
    const fcy = ft + fh / 2
    let cardTop = fcy - ch / 2
    if (compact) {
      // El sello (M3) va sobre las tarjetas: se reserva su alto y no se sale del área.
      const room = sth * 0.75
      const below = tight || !$.details ? 0 : $.details.offsetHeight + 16
      cardTop = Math.max(room, Math.min(cardTop, a.h - ch - below))
    }

    // M1: rects de los imanes medidos una vez (relativos al stage), no en cada frame.
    const magRects = magnets.map((m) => {
      const hit = m.parentElement ?? m
      const off = offsetIn(hit, stage)
      return { x: off.x, y: off.y, w: hit.offsetWidth, h: hit.offsetHeight }
    })

    L = {
      a,
      H,
      compact,
      cs,
      port,
      VW,
      VH,
      fw,
      fh,
      fc: { x: fl + fw / 2, y: ft + fh / 2 },
      bench5,
      tile,
      home,
      pins: pinPos,
      cw,
      ch,
      vr,
      stw: $.stamp ? $.stamp.offsetWidth : 0,
      sth,
      counterFits,
      cardTop,
      vsY: cardTop + ch / 2,
      magnets: magRects,
    }
    wake()
  }

  function setSport(s: Sport, silent = false) {
    if (!silent && s === sport) return
    if (!silent) {
      prev = sport
      sportAt = performance.now()
    }
    sport = s
    if ($.ballFutbol) $.ballFutbol.style.display = s === 'futbol' ? 'block' : 'none'
    if ($.ballBasket) $.ballBasket.style.display = s === 'basket' ? 'block' : 'none'
    wake()
  }

  const onProg = (e: Event) => {
    const r = trk.getBoundingClientRect()
    const top = window.scrollY + r.top
    const tot = r.height - window.innerHeight
    const s = Number((e.currentTarget as HTMLElement).dataset.s)
    window.scrollTo({ top: top + (STOPS[s] ?? 0) * tot, behavior: 'smooth' })
  }
  progs.forEach((el) => el.addEventListener('click', onProg))

  const activity = () => {
    lastActivity = performance.now()
    wake()
  }
  const onMove = (e: PointerEvent) => {
    ptr.x = e.clientX
    ptr.y = e.clientY
    if (e.pointerType === 'mouse') {
      ptr.mouse = true
      ptr.inside = true
    } else ptr.touchAt = performance.now()
    activity()
  }
  const onDown = (e: PointerEvent) => {
    ptr.x = e.clientX
    ptr.y = e.clientY
    if (e.pointerType !== 'mouse') {
      ptr.touchAt = performance.now()
      ptr.mouse = false
    }
    activity()
  }
  const onLeave = () => {
    ptr.inside = false
    wake()
  }
  // A2: sin `requestPermission()`. Si el navegador entrega la orientación sin pedirla, se usa.
  const onOri = (e: DeviceOrientationEvent) => {
    if (e.gamma == null || e.beta == null) return
    tilt = { x: clamp(e.gamma / 30, -1, 1), y: clamp((e.beta - 45) / 30, -1, 1) }
    wake()
  }
  const onVisibility = () => {
    if (!document.hidden) wake()
  }
  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('pointerdown', onDown, { passive: true })
  window.addEventListener('scroll', activity, { passive: true })
  document.documentElement.addEventListener('mouseleave', onLeave)
  window.addEventListener('deviceorientation', onOri)
  document.addEventListener('visibilitychange', onVisibility)

  // M1: el loop solo corre con el hero en pantalla.
  const io =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
          for (const en of entries) visible = en.isIntersecting
          if (visible) wake()
        })
      : null
  io?.observe(trk)

  function wake(ms = 2500) {
    if (dead) return
    awakeUntil = Math.max(awakeUntil, performance.now() + ms)
    if (!running && visible && !document.hidden) {
      running = true
      last = performance.now()
      raf = requestAnimationFrame(frame)
    }
  }

  function frame(now: number) {
    if (dead) return
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
    last = now
    if (!L) {
      running = false
      return
    }
    const it = now - t0
    const r = trk.getBoundingClientRect()
    const vh = window.innerHeight
    const raw = clamp(-r.top / Math.max(1, r.height - vh))
    P += (raw - P) * (1 - Math.exp(-dt * 9))
    if (Math.abs(raw - P) < 1e-4) P = raw
    const p = P
    o.onProgress?.(raw)
    const scene = sceneAt(p)
    // Stage sticky: su posición en pantalla sale del rect del track (sin otra lectura).
    const stageTop = r.top > 0 ? r.top : Math.min(0, r.bottom - L.H)
    const stageLeft = r.left

    const z = ease.inOut(seg(p, 0.23, 0.36)) * (1 - ease.inOut(seg(p, 0.5, 0.6)))
    const fs = lerp(1, (L.tile * 0.6) / L.fw, z)
    const ftx = (L.home.x - L.fc.x) * z
    const fty = (L.home.y - L.fc.y) * z
    fld.style.transform = `${tr3(ftx, fty)} scale(${fs})`
    fld.style.opacity = String(1 - 0.6 * ease.out(seg(p, 0.52, 0.62)))
    // El "vs" de la cancha se va antes de que entre el disco vs (escena 3), si no se asoma detrás.
    if ($.fieldVs) $.fieldVs.style.opacity = String(1 - seg(p, 0.5, 0.56))
    // Rect de la cancha calculado (antes: getBoundingClientRect tras escribir el transform).
    const frW = L.fw * fs
    const frH = L.fh * fs
    const fr = {
      left: stageLeft + L.a.x + L.fc.x + ftx - frW / 2,
      top: stageTop + L.a.y + L.fc.y + fty - frH / 2,
      width: frW,
      height: frH,
    }

    let tx: number | null = null
    let ty = 0
    let at = 0
    if (ptr.mouse && ptr.inside) {
      tx = ptr.x
      ty = ptr.y
      at = 1
    } else if (now - ptr.touchAt < 1200) {
      tx = ptr.x
      ty = ptr.y
      at = 1
    } else if (tilt) {
      tx = fr.left + fr.width * (0.5 + tilt.x * 0.4)
      ty = fr.top + fr.height * (0.5 + tilt.y * 0.4)
      at = 0.7
    }
    if (tx !== null) {
      spring(mc.x, ((tx - fr.left) / fr.width) * L.VW, 110, 11, dt)
      spring(mc.y, ((ty - fr.top) / fr.height) * L.VH, 110, 11, dt)
    }
    spring(mc.a, at * (1 - z) * 0.32 * o.mesh, 60, 12, dt)

    const sd = ease.out(clamp((now - sportAt) / 900))
    const intro = ease.out(clamp((it - 100) / 1100))
    const gA = G[sport]
    gA.g.style.opacity = '1'
    gA.g.style.strokeDashoffset = String(1 - Math.min(intro, sd))
    if (prev) {
      const f = 1 - clamp((now - sportAt) / 380)
      G[prev].g.style.opacity = String(f)
      if (f <= 0) prev = null
    }
    ;(['futbol', 'basket'] as const).forEach((s) => {
      if (s !== sport && s !== prev) G[s].g.style.opacity = '0'
    })
    const am = Math.max(0, mc.a.x)
    const rad = L.VW * 0.15
    drawGroup(gA, mc.x.x, mc.y.x, am, rad)
    if (prev) drawGroup(G[prev], mc.x.x, mc.y.x, am, rad)

    const form = FORMS[sport]
    const cOut = seg(p, 0.24, 0.31)
    let landed = 0
    let mx = 0
    let my = 0
    if (tx !== null) {
      mx = clamp((tx - (fr.left + fr.width / 2)) / (fr.width / 2), -1.3, 1.3)
      my = clamp((ty - (fr.top + fr.height / 2)) / (fr.height / 2), -1.3, 1.3)
    }
    // M2: el vaivén sin puntero se apaga a los 5 s sin actividad.
    const idleK = tx === null && cOut < 1 ? 1 - clamp((now - lastActivity - 5000) / 800) : 0
    const Lc = L
    chips.forEach((c, i) => {
      const S = CS[i]
      let gx: number
      let gy: number
      let sc = 1
      if (i < 5) {
        const f = form[i]
        gx = (Lc.port ? f[1] / 600 : f[0] / 1000) * Lc.fw
        gy = (Lc.port ? f[0] / 1000 : f[1] / 600) * Lc.fh
      } else {
        gx = Lc.bench5[i - 5][0]
        gy = Lc.bench5[i - 5][1]
        sc = 0.84
      }
      if (!S.ok) {
        S.x.x = gx
        S.y.x = gy
        S.ok = true
      }
      spring(S.x, gx, 120, 16, dt)
      spring(S.y, gy, 120, 16, dt)
      const e0 = clamp((it - 380 - i * 95) / 650)
      const e = ease.back(e0)
      const dx = S.x.x - Lc.fw / 2
      const dy = S.y.x - Lc.fh / 2
      const dl = Math.hypot(dx, dy) || 1
      const far = Math.max(Lc.a.w, Lc.a.h) * 0.85
      c.style.transform = `${tr3(S.x.x + (dx / dl) * far * (1 - e) - Lc.cs / 2, S.y.x + (dy / dl) * far * (1 - e) - Lc.cs / 2)} rotate(${(i % 2 ? 1 : -1) * 140 * (1 - e)}deg) scale(${sc})`
      c.style.opacity = String(e0 > 0 ? 1 - cOut : 0)
      if (e0 >= 1) landed++
      const dep = (4 + (i % 3) * 4) * (Lc.cs / 44)
      const K = 36 + i * 14
      const idle = idleK > 0 ? Math.sin(now / 900 + i * 1.7) * 0.25 * idleK : 0
      spring(S.px, (mx + idle) * dep, K, 9 + i * 0.6, dt)
      spring(S.py, (my + idle * 0.6) * dep, K, 9 + i * 0.6, dt)
      const ci = chipIn[i]
      if (ci) ci.style.transform = tr3(S.px.x, S.py.x)
      const ce = chipEye[i]
      if (ce) {
        const ang = tx !== null ? Math.atan2(ty - (fr.top + S.y.x * fs), tx - (fr.left + S.x.x * fs)) : Lc.port ? Math.PI / 2 : 0
        let d = ang - S.ang
        d = (((d + Math.PI) % TAU) + TAU) % TAU - Math.PI
        S.ang += d * (1 - Math.exp(-dt * 10))
        ce.style.transform = `rotate(${S.ang}rad)`
      }
    })
    slots.forEach((el, j) => {
      const b = Lc.bench5[3 + j]
      const e0 = clamp((it - 1300 - j * 120) / 500)
      el.style.transform = `${tr3(b[0] - Lc.cs / 2, b[1] - Lc.cs / 2)} scale(${0.84 * ease.back(e0)})`
      el.style.opacity = String(e0 > 0 ? 1 - cOut : 0)
    })
    // M4: "N jugadores", sin cupo máximo (la app no tiene cupos).
    const ct = String(landed)
    if ($.count && ct !== lastCount) {
      $.count.textContent = ct
      lastCount = ct
    }
    if ($.counter) $.counter.style.opacity = String(L.counterFits ? clamp((it - 500) / 400) * (1 - cOut) : 0)

    let ringBusy = false
    if (map) {
      const mi = ease.out(seg(p, 0.27, 0.37))
      const mo = ease.inOut(seg(p, 0.5, 0.57))
      const op = mi * (1 - mo)
      map.style.opacity = String(op)
      map.style.visibility = op < 0.01 ? 'hidden' : 'visible'
      map.style.transform = `scale(${lerp(0.94, 1, mi) * lerp(1, 1.28, mo)})`
      if (op > 0.01) {
        // SCRUM-204: cada contorno se dibuja desde "tu comuna" hacia afuera.
        shapes.forEach((el, i) => {
          const t = ease.out(seg(p, 0.27 + shapeD[i] * 0.013, 0.34 + shapeD[i] * 0.013))
          el.style.opacity = String(clamp(t * 1.5))
          el.style.transform = `scale(${lerp(0.84, 1, t)})`
          const pa = shapePath[i]
          if (pa) pa.style.strokeDashoffset = String(1 - t)
        })
        const h = ease.out(seg(p, 0.43, 0.47))
        pins.forEach((el, i) => {
          const t = seg(p, 0.36 + i * 0.022, 0.41 + i * 0.022)
          const hl = el.hasAttribute('data-hl')
          const pp = Lc.pins[i]
          el.style.opacity = String(clamp(t * 2))
          el.style.transform = `${tr3(pp.x, pp.y + (1 - ease.back(t)) * -30)} scale(${hl ? 1 + 0.08 * h : 1})`
          // B2: se atenúa el punto y se achica la etiqueta; el texto siempre a opacidad 1.
          if (!hl) {
            const dot = pinDot[i]
            const lab = pinLabel[i]
            if (dot) dot.style.opacity = String(1 - 0.55 * h)
            if (lab) lab.style.transform = `scale(${1 - 0.08 * h})`
          }
          const row = rivalRows[i]
          if (row) row.style.opacity = String(clamp(t * 2))
        })
        if ($.ring) {
          // M2: el anillo late 3 veces y queda quieto.
          if (h > 0) {
            if (ringAt < 0) ringAt = now
            const cyc = (now - ringAt) / 1300
            const f = cyc % 1
            const on = cyc < 3
            ringBusy = on
            $.ring.style.transform = `scale(${1 + (on ? f : 0) * 1.8})`
            $.ring.style.opacity = String(on ? (1 - f) * h : 0)
          } else {
            ringAt = -1
            $.ring.style.opacity = '0'
          }
        }
        if ($.home) $.home.style.opacity = String(ease.out(seg(p, 0.33, 0.37)))
        if ($.link) $.link.style.strokeDashoffset = String(1 - ease.inOut(seg(p, 0.44, 0.49)))
      }
    }

    const A = $.cardA
    const B = $.cardB
    if (A && B) {
      const fa = seg(p, 0.56, 0.66)
      const fly = Math.pow(fa, 1.7)
      const rec = bump(seg(p, 0.66, 0.71)) * 12
      const dip = bump(seg(p, 0.835, 0.875)) * 6
      const off = L.a.w * 0.8
      const ax = L.fc.x - L.vr * 0.55 - L.cw
      const bx = L.fc.x + L.vr * 0.55
      const cy = L.cardTop + dip
      const ro = lerp(12, 0, ease.out(fa))
      A.style.transform = `${tr3(ax - (1 - fly) * off - rec, cy)} rotate(${-ro}deg)`
      B.style.transform = `${tr3(bx + (1 - fly) * off + rec, cy)} rotate(${ro}deg)`
      const co = String(clamp(fa * 5))
      A.style.opacity = co
      B.style.opacity = co
    }
    if ($.vsdisc) {
      const vi = seg(p, 0.55, 0.61)
      const s = ease.back(vi) * (1 + 0.22 * bump(seg(p, 0.655, 0.7)))
      $.vsdisc.style.transform = `${tr3(L.fc.x - L.vr, L.vsY - L.vr)} scale(${s})`
      $.vsdisc.style.opacity = String(clamp(vi * 2))
    }
    if ($.pulse) {
      const pt = seg(p, 0.66, 0.73)
      $.pulse.style.transform = `${tr3(L.fc.x - L.vr, L.vsY - L.vr)} scale(${lerp(0.9, 3.2, ease.out(pt))})`
      $.pulse.style.opacity = String(pt > 0 && pt < 1 ? (1 - pt) * 0.9 : 0)
    }
    if ($.details) {
      $.details.style.transform = tr3(0, L.cardTop + L.ch + 16)
      details.forEach((el, i) => {
        const t = ease.out(seg(p, 0.68 + i * 0.02, 0.73 + i * 0.02))
        el.style.opacity = String(t)
        el.style.transform = tr3(0, (1 - t) * 14)
      })
    }
    if ($.stamp) {
      // M3: el sello aterriza sobre el borde superior de las tarjetas (eje del vs) y a .9:
      // los nombres de ambos equipos quedan legibles.
      const st = seg(p, 0.78, 0.84)
      const e = ease.expo(st)
      const sy = L.cardTop - L.sth * 0.45
      $.stamp.style.transform = `${tr3(L.fc.x - L.stw / 2, sy - L.sth / 2)} rotate(${lerp(-26, -8, e)}deg) scale(${lerp(2.6, 0.9, e)})`
      $.stamp.style.opacity = String(clamp(st * 3))
    }
    const k = seg(p, 0.79, 0.81)
    if ($.ok) $.ok.style.opacity = String(k)
    if ($.pending) $.pending.style.opacity = String(1 - k)
    if ($.done) $.done.style.opacity = String(k)
    if ($.sent) $.sent.style.opacity = String(1 - k)
    if (p > 0.84 && !hopped) {
      hopped = true
      hopAt = now
    }
    if (p < 0.8) hopped = false
    minis.forEach((el, i) => {
      const t = (now - hopAt - i * 40) / 650
      el.style.transform = tr3(0, t > 0 && t < 1 ? -Math.abs(Math.sin(t * TAU)) * (1 - t) * 12 : 0)
    })

    // B3: los textos nunca salen del árbol de accesibilidad; los ocultos no reciben clics.
    const capOp: number[] = []
    const live = liveScene(p)
    caps.forEach((el, i) => {
      const s = Number(el.dataset.s)
      const cs = capState(s, p)
      capOp[s] = cs.opacity
      el.style.opacity = String(cs.opacity)
      el.style.transform = tr3(0, cs.y)
      // SCRUM-67 (QA): 'auto' explícito, no ''. Con '' se borra el estilo en línea y vuelve a mandar
      // `.pz--motion .pz-cap:not(:first-child) { pointer-events: none }`: los CTA de la escena 4 no
      // respondían al clic ni al toque (con teclado sí).
      // SCRUM-86 (AC-1): puntero solo en la escena dominante (`liveScene`), nunca en dos a la vez.
      const pe = s === live ? 'auto' : 'none'
      if (pe !== capPE[i]) {
        el.style.pointerEvents = pe
        capPE[i] = pe
      }
    })
    const lo = lateOpacity(p)
    lates.forEach((el) => {
      el.style.opacity = String(lo)
      el.style.transform = tr3(0, (1 - lo) * 16)
    })
    // B4: un CTA que no se ve (opacidad < .5) no recibe foco. SCRUM-86: tampoco si su escena no
    // tiene el puntero (coherencia foco/puntero en el cruce de escenas).
    ctaRows.forEach((row) => {
      const eff = (capOp[row.cap] ?? 1) * (row.late ? lo : 1)
      const inert = eff < 0.5 || row.cap !== live
      if (inert !== row.inert) {
        row.el.toggleAttribute('inert', inert)
        row.inert = inert
      }
      // SCRUM-105/154: en el cruce, el CTA sin puntero (el que sale o el que entra) no queda
      // visible (opacidad 0 en el mismo frame; `.pz-ctas` no tiene transición de opacidad).
      const hidden = ctaHidden(row.cap, p, live)
      if (hidden !== row.hidden) {
        row.el.style.opacity = hidden ? '0' : ''
        row.hidden = hidden
      }
    })
    // SCRUM-84 (UX #6): fuera de compacto, la cabecera ofrece "Crear cuenta" solo cuando
    // ningún CTA de escena está a la vista (así hay un único azul por pantalla).
    const headOff = L.compact || ctaRows.some((row) => !row.inert)
    if ($.headCta && headOff !== headCtaOff) {
      $.headCta.toggleAttribute('data-off', headOff)
      $.headCta.toggleAttribute('inert', headOff)
      headCtaOff = headOff
    }
    // SCRUM-84 (UX #9): al final del recorrido ya no queda intro que saltar.
    const skipOff = p >= SKIP_OFF_AT
    if (skipOff !== skipsOff) {
      skips.forEach((el) => {
        el.toggleAttribute('data-off', skipOff)
        el.toggleAttribute('inert', skipOff)
      })
      skipsOff = skipOff
    }
    progs.forEach((el) => {
      const s = Number(el.dataset.s)
      const f = el.querySelector<HTMLElement>('[data-fx="prog-fill"]')
      const w = NAV_WINDOWS[s]
      if (f) f.style.transform = `scaleX(${Math.max(0.0001, s === 0 ? Math.max(seg(p, 0, 0.2), 0.04) : seg(p, w[0], w[1]))})`
    })
    if (scene !== lastScene) {
      progs.forEach((el) => {
        const on = Number(el.dataset.s) === scene
        el.style.opacity = on ? '1' : '0.75'
        if (on) el.setAttribute('aria-current', 'step')
        else el.removeAttribute('aria-current')
      })
      lastScene = scene
    }

    // A1: imán sutil (≤ 6 px) solo en la cara del botón; el área clicable no se mueve.
    const f12 = 1 - Math.exp(-dt * 12)
    let magBusy = false
    magnets.forEach((m, i) => {
      const cap = Number(m.closest<HTMLElement>('[data-fx="cap"]')?.dataset.s ?? 0)
      const inLate = !!m.closest('[data-fx="late"]')
      const shown = (capOp[cap] ?? 0) > 0.98 && (!inLate || lo > 0.98)
      let txm = 0
      let tym = 0
      const rr = Lc.magnets[i]
      if (ptr.mouse && ptr.inside && shown && rr && rr.w > 0) {
        const cx = stageLeft + rr.x + rr.w / 2
        const cy = stageTop + rr.y + rr.h / 2
        const dx = ptr.x - cx
        const dy = ptr.y - cy
        if (Math.hypot(dx, dy) < Math.max(rr.w, rr.h) * 0.5 + 46) {
          txm = clamp(dx * 0.22, -MAGNET_MAX, MAGNET_MAX)
          tym = clamp(dy * 0.3, -MAGNET_MAX, MAGNET_MAX)
        }
      }
      const M = mag[i]
      M.x = lerp(M.x, txm, f12)
      M.y = lerp(M.y, tym, f12)
      if (Math.abs(M.x - txm) > 0.05 || Math.abs(M.y - tym) > 0.05 || txm || tym) magBusy = true
      m.style.transform = tr3(M.x, M.y)
    })

    // A1: pelota acompañante, solo con mouse y sobre la cancha visible; el cursor nativo se queda.
    const overField =
      ptr.x >= fr.left && ptr.x <= fr.left + fr.width && ptr.y >= fr.top && ptr.y <= fr.top + fr.height
    const bOn = ballAllowed && ptr.mouse && ptr.inside && p < 0.3 && overField
    if ($.ball) {
      spring(ball.x, ptr.x, 520, 34, dt)
      spring(ball.y, ptr.y, 520, 34, dt)
      ball.o += ((bOn ? 1 : 0) - ball.o) * f12
      ball.rot += ball.x.v * dt * 5.2
      $.ball.style.transform = tr3(ball.x.x - 11, ball.y.x - 11)
      $.ball.style.opacity = String(ball.o)
      const lk = sport === 'futbol' ? $.ballFutbol : $.ballBasket
      if (lk) lk.style.transform = `rotate(${ball.rot}deg)`
      const spd = Math.hypot(ball.x.v, ball.y.v)
      tr.forEach((t, i) => {
        const pv = i ? tr[i - 1] : { x: ball.x.x, y: ball.y.x }
        const f = 1 - Math.exp(-dt * (30 - i * 3))
        t.x += (pv.x - t.x) * f
        t.y += (pv.y - t.y) * f
        trail[i].style.transform = `${tr3(t.x - 5, t.y - 5)} scale(${1 - i * 0.12})`
        trail[i].style.opacity = String(ball.o * clamp(spd / 900) * (0.42 - i * 0.07))
      })
    }

    // M1: se sigue animando solo si algo cambia; si no, el loop duerme hasta el próximo evento.
    const busy =
      now < awakeUntil ||
      Math.abs(raw - P) > 1e-4 ||
      ringBusy ||
      magBusy ||
      bOn ||
      ball.o > 0.01 ||
      (idleK > 0 && p < 0.31) ||
      now - hopAt < 900
    if (busy && visible && !document.hidden) raf = requestAnimationFrame(frame)
    else running = false
  }

  setSport(sport, true)
  layout()
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => layout()) : null
  ro?.observe(stg)
  const onResize = () => layout()
  if (!ro) window.addEventListener('resize', onResize)
  void document.fonts?.ready.then(() => layout())
  wake(3000)

  return {
    setSport: (s: Sport) => setSport(s),
    layout,
    destroy() {
      dead = true
      running = false
      cancelAnimationFrame(raf)
      ro?.disconnect()
      io?.disconnect()
      window.removeEventListener('resize', onResize)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('scroll', activity)
      document.documentElement.removeEventListener('mouseleave', onLeave)
      window.removeEventListener('deviceorientation', onOri)
      document.removeEventListener('visibilitychange', onVisibility)
      progs.forEach((el) => el.removeEventListener('click', onProg))
      ;(['futbol', 'basket'] as const).forEach((s) => G[s].g.remove())
    },
  }
}
