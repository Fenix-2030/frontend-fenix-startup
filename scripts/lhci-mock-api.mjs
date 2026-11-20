// SCRUM-182 · API de mentira para Lighthouse CI (solo CI y local, nunca en dist/ ni en prod).
//
// - `node:http`, sin dependencias. Escucha en 127.0.0.1:4010 (LHCI_MOCK_PORT).
// - Responde con la forma real del contrato (envelopes de `src/services/*.ts`) y datos ficticios
//   (sin PII real) suficientes para pintar cada pantalla completa.
// - Sesión: el refresh responde 200 con un accessToken de mentira (sin cookie). Las peticiones
//   que llegan desde un origen "anónimo" (por defecto http://127.0.0.1:4174) o con `ANON=1`
//   reciben 401 en el refresh: así la landing, el login y el registro se miden como los ve un
//   visitante sin sesión (con sesión, `/` redirige a `/muro`).
// - Ruta sin mock = 501. Se registra en LHCI_MOCK_REPORT (JSON) y `lhci-run.mjs` hace fallar el
//   job listando método + ruta (también como anotación del check): una pantalla medida que llama
//   a un endpoint nuevo debe agregar su ruta en la tabla `routes` de este archivo.
import { createServer } from 'node:http'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

/** Hora en punto `days` días adelante (estable dentro de una corrida). */
function at(days, hour) {
  const base = new Date()
  base.setUTCHours(hour, 0, 0, 0)
  return new Date(base.getTime() + days * DAY).toISOString()
}

const CREATED = '2026-10-01T15:00:00.000Z'

const comunas = [
  { id: 'cmn-nunoa', nombre: 'Ñuñoa' },
  { id: 'cmn-providencia', nombre: 'Providencia' },
  { id: 'cmn-santiago', nombre: 'Santiago' },
  { id: 'cmn-macul', nombre: 'Macul' },
  { id: 'cmn-la-florida', nombre: 'La Florida' },
  { id: 'cmn-las-condes', nombre: 'Las Condes' },
  { id: 'cmn-maipu', nombre: 'Maipú' },
  { id: 'cmn-penalolen', nombre: 'Peñalolén' },
]

const me = {
  id: 'usr-demo',
  email: 'capitan@example.test',
  nombre: 'Capitana Demo',
  createdAt: CREATED,
  comunas: [comunas[0], comunas[1]],
}

const teams = [
  {
    id: 'team-halcones',
    name: 'Halcones de Ñuñoa',
    sport: 'futbol',
    format: 'f7',
    logoUrl: null,
    memberCount: 9,
    myRole: 'capitan',
    createdAt: CREATED,
    comunas: [comunas[0], comunas[1]],
  },
  {
    id: 'team-aros',
    name: 'Aros del Parque',
    sport: 'basquetbol',
    logoUrl: null,
    memberCount: 6,
    myRole: 'jugador',
    createdAt: CREATED,
    comunas: [comunas[1]],
  },
  {
    id: 'team-pumas',
    name: 'Pumas del Barrio',
    sport: 'futbol',
    logoUrl: null,
    memberCount: 11,
    myRole: 'capitan',
    createdAt: CREATED,
    comunas: [comunas[3]],
  },
]

const rivals = [
  { id: 'team-lobos', name: 'Lobos de Macul', sport: 'futbol', logoUrl: null, comunas: [comunas[3]], sharedComunas: 1 },
  { id: 'team-condor', name: 'Cóndor FC', sport: 'futbol', logoUrl: null, comunas: [comunas[0]], sharedComunas: 1 },
  { id: 'team-toros', name: 'Toros del Sur', sport: 'futbol', logoUrl: null, comunas: [comunas[4]], sharedComunas: 0 },
]

const venues = [
  {
    id: 'venue-estadio-nunoa',
    name: 'Cancha Estadio Ñuñoa',
    sports: ['futbol'],
    city: 'Santiago',
    address: 'Av. Grecia 2001',
    photos: [],
    lat: -33.4569,
    lng: -70.6023,
    createdAt: CREATED,
    comuna: comunas[0],
    inTeamComunas: true,
    // SCRUM-236: con precio, el paso de cancha muestra el costo y la cuota.
    price: { perHour: 24000, format: 'f7', note: null },
  },
  {
    id: 'venue-parque-bustamante',
    name: 'Multicancha Parque Bustamante',
    sports: ['futbol', 'basquetbol'],
    city: 'Santiago',
    address: 'Av. Bustamante 50',
    photos: [],
    lat: -33.4442,
    lng: -70.6311,
    createdAt: CREATED,
    comuna: comunas[1],
    inTeamComunas: true,
  },
  {
    id: 'venue-macul',
    name: 'Complejo Deportivo Macul',
    sports: ['futbol'],
    city: 'Santiago',
    address: 'Av. Macul 3500',
    photos: [],
    lat: null,
    lng: null,
    createdAt: CREATED,
    comuna: comunas[3],
    inTeamComunas: false,
  },
]

function venueDetail(venue) {
  return { ...venue, archived: false, updatedAt: CREATED, owner: { id: 'usr-admin', nombre: 'Admin Cancha' } }
}

function matchVenue(venue) {
  return { id: venue.id, name: venue.name, address: venue.address, city: venue.city, comuna: venue.comuna }
}

function matchSummary(id, { status, days, rival, venue, mine = true }) {
  const start = at(days, 23)
  return {
    id,
    sport: 'futbol',
    status,
    startAt: start,
    endAt: new Date(new Date(start).getTime() + HOUR).toISOString(),
    createdAt: CREATED,
    venue: matchVenue(venue),
    teams: [
      { id: teams[0].id, name: teams[0].name, sport: 'futbol', logoUrl: null, side: 'proponente' },
      { id: rival.id, name: rival.name, sport: 'futbol', logoUrl: null, side: 'rival' },
    ],
    ownerId: me.id,
    viewer: {
      isOwner: mine,
      myTeamSide: 'proponente',
      canAccept: false,
      canReject: false,
      canCancel: status === 'propuesto' || status === 'confirmado',
    },
  }
}

/** Partido fixture que mide Lighthouse en `/partidos/<id>` (El Desafío, SCRUM-126). */
export const FIXTURE_MATCH_ID = 'match-desafio'

const matches = [
  matchSummary(FIXTURE_MATCH_ID, { status: 'propuesto', days: 3, rival: rivals[0], venue: venues[0] }),
  matchSummary('match-confirmado', { status: 'confirmado', days: 5, rival: rivals[1], venue: venues[1] }),
  matchSummary('match-semana', { status: 'confirmado', days: 9, rival: rivals[2], venue: venues[2] }),
]

/**
 * `GET /api/matches?pendingResult=true` (SCRUM-198): partido confirmado que ya se jugó y al que le
 * falta el resultado del capitán. El Muro lo muestra en la tarjeta "Falta el resultado".
 */
const pendingResultMatches = [
  {
    ...matchSummary('match-jugado', { status: 'confirmado', days: -2, rival: rivals[1], venue: venues[1] }),
    closure: { status: 'PENDING', myReport: null, rivalReport: null, result: null },
  },
]

function matchDetail(match) {
  return { ...match, updatedAt: CREATED, owner: { id: me.id, name: me.nombre }, cancellation: null }
}

const posts = [
  {
    id: 'post-1',
    body: '¡Buscamos rival para el sábado en la tarde! Cancha de pasto sintético, 7 vs 7.',
    createdAt: at(-1, 14),
    author: { id: me.id, nombre: me.nombre },
    audience: { type: 'comuna', comuna: { id: comunas[0].id, name: comunas[0].nombre } },
    match: null,
    cheersCount: 4,
    cheeredByMe: false,
    commentsCount: 2,
    canDelete: true,
  },
  {
    id: 'post-2',
    body: 'Gran partido ayer contra Cóndor FC. Gracias por el juego limpio.',
    createdAt: at(-2, 22),
    author: { id: 'usr-jugador', nombre: 'Jugador Demo' },
    audience: { type: 'team', team: { id: teams[0].id, name: teams[0].name } },
    match: {
      id: 'match-confirmado',
      status: 'confirmado',
      startAt: matches[1].startAt,
      endAt: matches[1].endAt,
      venue: { id: venues[1].id, name: venues[1].name },
      teams: {
        proponente: { id: teams[0].id, name: teams[0].name },
        rival: { id: rivals[1].id, name: rivals[1].name },
      },
    },
    cheersCount: 9,
    cheeredByMe: true,
    commentsCount: 0,
    canDelete: false,
  },
  {
    id: 'post-3',
    body: 'Se arrienda la multicancha del parque los martes desde las 20:00.',
    createdAt: at(-3, 18),
    author: { id: 'usr-admin', nombre: 'Admin Cancha' },
    audience: { type: 'comuna', comuna: { id: comunas[1].id, name: comunas[1].nombre } },
    match: null,
    cheersCount: 1,
    cheeredByMe: false,
    commentsCount: 0,
    canDelete: false,
  },
]

// Publicación con resultado (SCRUM-199): forma `PostResultMatch`; el Muro pide el cara a cara.
posts.splice(1, 0, {
  id: 'post-resultado',
  body: 'Partidazo en el Estadio Ñuñoa. Nos vemos en la revancha.',
  createdAt: at(-1, 23),
  author: { id: me.id, nombre: me.nombre },
  audience: { type: 'comuna', comuna: { id: comunas[0].id, name: comunas[0].nombre } },
  match: {
    id: 'match-revancha',
    home: { teamId: teams[0].id, name: teams[0].name },
    away: { teamId: rivals[0].id, name: rivals[0].name },
    result: { home: 3, away: 2 },
    playedAt: at(-1, 21),
    venueName: venues[0].name,
  },
  cheersCount: 12,
  cheeredByMe: false,
  commentsCount: 3,
  canDelete: true,
})

/** Notificaciones (SCRUM-196, contrato SCRUM-192): la campana del Muro pide el contador. */
const notifications = [
  {
    id: 'ntf-1',
    type: 'CHALLENGE_RECEIVED',
    category: 'partidos',
    read: false,
    createdAt: at(-1, 12),
    actor: { name: 'Capitán Lobos' },
    actorCount: 1,
    team: { id: teams[0].id, name: teams[0].name },
    match: {
      id: FIXTURE_MATCH_ID,
      homeTeamName: rivals[0].name,
      awayTeamName: teams[0].name,
      startAt: matches[0].startAt,
      venueName: venues[0].name,
    },
    post: null,
    comment: null,
  },
  {
    id: 'ntf-2',
    type: 'POST_CHEER',
    category: 'muro',
    read: false,
    createdAt: at(-1, 10),
    actor: { name: 'Jugador Demo' },
    actorCount: 3,
    team: null,
    match: null,
    post: { id: 'post-1', excerpt: '¡Buscamos rival para el sábado en la tarde!' },
    comment: null,
  },
]

const comments = [
  { id: 'cmt-1', body: 'Nosotros jugamos, ¿a qué hora?', createdAt: at(-1, 15), author: { id: 'usr-rival', nombre: 'Rival Demo' }, canDelete: false },
  { id: 'cmt-2', body: 'A las 18:00, ¿les sirve?', createdAt: at(-1, 16), author: { id: me.id, nombre: me.nombre }, canDelete: true },
]

function ok(data) {
  return { status: 200, body: { status: 'success', data } }
}

/**
 * `GET /api/teams/:teamId/availability` (SCRUM-224): las 21 casillas (7 días × 3 franjas), con más
 * gente de noche y el fin de semana. `members` va en null: el panel solo usa los conteos.
 */
function teamAvailability(team) {
  const total = team.memberCount
  const slots = []
  for (let day = 1; day <= 7; day++) {
    for (const [index, slot] of ['manana', 'tarde', 'noche'].entries()) {
      const weekend = day >= 6 ? 2 : 0
      const count = Math.max(0, Math.min(total, Math.round(total / 3) + index + weekend - (day === 1 ? 2 : 0)))
      slots.push({ day, slot, count, members: null })
    }
  }
  return { membersTotal: total, membersAnswered: Math.max(1, total - 2), slots }
}

function notFound() {
  return { status: 404, body: { status: 'error', message: 'No encontrado.' } }
}

function page(list, query) {
  const limit = Math.min(Number(query.get('limit') ?? 20) || 20, 50)
  const offset = Number(query.get('offset') ?? 0) || 0
  return { items: list.slice(offset, offset + limit), total: list.length, limit, offset }
}

/**
 * Tabla de rutas: [método, patrón, handler]. El patrón usa `:param`.
 * Mantén el orden: lo específico antes que lo genérico.
 */
const routes = [
  ['POST', '/api/auth/refresh', (ctx) => (ctx.anon
    ? { status: 401, body: { status: 'error', message: 'Sesión no válida.' } }
    : ok({ accessToken: 'lhci-mock-access-token' }))],
  ['POST', '/api/auth/logout', () => ({ status: 204 })],
  ['GET', '/api/users/me', () => ok({ user: me })],
  ['GET', '/api/comunas', () => ok({ comunas })],
  ['GET', '/api/teams', () => ok({ teams })],
  ['GET', '/api/teams/:teamId/rivals', (ctx) => {
    const p = page(rivals, ctx.query)
    return ok({ teams: p.items, total: p.total, limit: p.limit, offset: p.offset, teamHasComunas: true })
  }],
  // SCRUM-234: el panel del capitán del muro lee la disponibilidad semanal del equipo.
  ['GET', '/api/teams/:teamId/availability', (ctx) => {
    const team = teams.find((t) => t.id === ctx.params.teamId)
    if (!team) return notFound()
    return ok(teamAvailability(team))
  }],
  ['GET', '/api/teams/:teamId', (ctx) => {
    const team = teams.find((t) => t.id === ctx.params.teamId)
    if (!team) return notFound()
    return ok({
      id: team.id,
      name: team.name,
      sport: team.sport,
      logoUrl: null,
      archived: false,
      createdAt: CREATED,
      updatedAt: CREATED,
      comunas: team.comunas,
      members: [
        { userId: me.id, role: 'capitan', joinedAt: CREATED, user: { id: me.id, email: me.email, name: me.nombre } },
        { userId: 'usr-jugador', role: 'jugador', joinedAt: CREATED, user: { id: 'usr-jugador', email: 'jugador@example.test', name: 'Jugador Demo' } },
      ],
    })
  }],
  ['GET', '/api/venues/:venueId/occupancy', (ctx) => ok({
    venueId: ctx.params.venueId,
    from: ctx.query.get('from') ?? at(0, 0).slice(0, 10),
    days: Number(ctx.query.get('days') ?? 2),
    blocks: [{ startAt: at(0, 22), endAt: at(0, 23) }],
  })],
  ['GET', '/api/venues/:venueId', (ctx) => {
    const venue = venues.find((v) => v.id === ctx.params.venueId)
    return venue ? ok(venueDetail(venue)) : notFound()
  }],
  ['GET', '/api/venues', (ctx) => {
    const sport = ctx.query.get('sport')
    const list = sport ? venues.filter((v) => v.sports.includes(sport)) : venues
    const p = page(list, ctx.query)
    return ok({ venues: p.items, total: p.total, limit: p.limit, offset: p.offset })
  }],
  ['GET', '/api/matches/head-to-head', () => ok({ teamAWins: 2, teamBWins: 1, draws: 1, played: 4 })],
  ['GET', '/api/matches/:matchId', (ctx) => {
    const match = matches.find((m) => m.id === ctx.params.matchId)
    return match ? ok(matchDetail(match)) : notFound()
  }],
  ['GET', '/api/matches', (ctx) => {
    if (ctx.query.get('pendingResult') === 'true') {
      const p = page(pendingResultMatches, ctx.query)
      return ok({ matches: p.items, total: p.total, limit: p.limit, offset: p.offset })
    }
    let list = matches
    const status = ctx.query.get('status')
    if (status) list = list.filter((m) => m.status === status)
    // Bandeja "recibidos": el viewer es proponente en todos los fixtures, así que va vacía.
    if (ctx.query.get('scope') === 'received') list = []
    const p = page(list, ctx.query)
    return ok({ matches: p.items, total: p.total, limit: p.limit, offset: p.offset })
  }],
  ['GET', '/api/posts/:postId/comments', () => ok({ items: comments, nextCursor: null })],
  ['GET', '/api/posts/:postId', (ctx) => {
    const post = posts.find((p) => p.id === ctx.params.postId)
    return post ? ok(post) : notFound()
  }],
  ['GET', '/api/posts', () => ok({ items: posts, nextCursor: null })],
  ['GET', '/api/notifications/unread-count', () => {
    const unread = notifications.filter((n) => !n.read)
    const byCategory = { partidos: 0, muro: 0, equipo: 0 }
    for (const n of unread) byCategory[n.category] += 1
    return ok({ total: unread.length, byCategory })
  }],
  ['GET', '/api/notifications', (ctx) => {
    const category = ctx.query.get('category')
    const items = category ? notifications.filter((n) => n.category === category) : notifications
    return ok({ items, nextCursor: null })
  }],
  ['POST', '/api/notifications/read', () => ({ status: 204 })],
]

function compile(pattern) {
  const names = []
  const source = pattern.replace(/:[a-zA-Z]+/g, (name) => {
    names.push(name.slice(1))
    return '([^/]+)'
  })
  return { regex: new RegExp(`^${source}$`), names }
}

const compiled = routes.map(([method, pattern, handler]) => ({ method, pattern, handler, ...compile(pattern) }))

function match(method, pathname) {
  for (const route of compiled) {
    if (route.method !== method) continue
    const found = route.regex.exec(pathname)
    if (found) {
      const params = Object.fromEntries(route.names.map((name, i) => [name, decodeURIComponent(found[i + 1])]))
      return { route, params }
    }
  }
  return null
}

/**
 * Arranca el mock. Devuelve `{ server, close }`.
 * @param {{ port?: number, host?: string, allowedOrigins?: string[], anonOrigins?: string[],
 *   forceAnon?: boolean, reportPath?: string, log?: (line: string) => void }} [options]
 */
export function startMockApi(options = {}) {
  const port = options.port ?? 4010
  const host = options.host ?? '127.0.0.1'
  const allowedOrigins = new Set(options.allowedOrigins ?? ['http://127.0.0.1:4173', 'http://127.0.0.1:4174'])
  const anonOrigins = new Set(options.anonOrigins ?? ['http://127.0.0.1:4174'])
  const forceAnon = options.forceAnon ?? false
  const reportPath = options.reportPath ? resolve(options.reportPath) : null
  const log = options.log ?? ((line) => process.stdout.write(`${line}\n`))

  const report = { requests: 0, byRoute: {}, unmocked: {} }
  const writeReport = () => {
    if (!reportPath) return
    mkdirSync(dirname(reportPath), { recursive: true })
    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`)
  }
  writeReport()

  const server = createServer((req, res) => {
    const origin = req.headers.origin ?? ''
    if (allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Access-Control-Allow-Credentials', 'true')
      res.setHeader('Vary', 'Origin')
    }
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept')
      res.setHeader('Access-Control-Max-Age', '600')
      res.writeHead(204).end()
      return
    }

    const url = new URL(req.url ?? '/', `http://${host}:${port}`)
    const found = match(req.method ?? 'GET', url.pathname)
    const key = `${req.method} ${found ? found.route.pattern : url.pathname}`
    report.requests += 1

    // El cuerpo no se usa, pero se consume para no dejar el socket colgado.
    req.resume()
    req.on('end', () => {
      let result
      if (!found) {
        report.unmocked[key] = (report.unmocked[key] ?? 0) + 1
        log(`[lhci-mock] 501 sin mock: ${key}`)
        result = { status: 501, body: { status: 'error', message: `Sin mock: ${key}` } }
      } else {
        report.byRoute[key] = (report.byRoute[key] ?? 0) + 1
        const anon = forceAnon || anonOrigins.has(origin)
        result = found.route.handler({ params: found.params, query: url.searchParams, anon })
      }
      writeReport()
      if (result.status === 204 || result.body === undefined) {
        res.writeHead(result.status).end()
        return
      }
      res.writeHead(result.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(result.body))
    })
  })

  server.listen(port, host, () => log(`[lhci-mock] API de mentira en http://${host}:${port}${forceAnon ? ' (ANON=1)' : ''}`))
  return { server, close: () => new Promise((done) => server.close(() => done())) }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  startMockApi({
    port: Number(process.env.LHCI_MOCK_PORT ?? 4010),
    forceAnon: process.env.ANON === '1',
    reportPath: process.env.LHCI_MOCK_REPORT ?? '.lighthouseci/mock-api-report.json',
  })
}
