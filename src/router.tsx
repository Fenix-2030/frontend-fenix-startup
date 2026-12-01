import { createBrowserRouter } from 'react-router-dom'
import type { ReactElement } from 'react'
import { AppShell } from './analytics/AppShell'
import { RequireAuth, type RequireAuthTone } from './components/RequireAuth'
import { PreloadPage } from './components/PreloadPage'
import { RouteBoundary } from './components/RouteBoundary'
import { ROUTES } from './constants/routes'
import { preloadNewMatchPieces } from './features/desafios/lazyPieces'
import { lazyPage } from './lib/lazyPage'
import { Home } from './pages/Home'
import { NotFound } from './pages/NotFound'

/*
 * SCRUM-190 · Code-splitting por ruta: cada página (salvo la raíz) es un chunk aparte que baja al
 * visitarla. `Home` queda en la entrada: ya difiere la landing (SCRUM-53) y diferirla también
 * sumaría un viaje de red antes del LCP de `/`. Las páginas exportan por nombre.
 */
const Login = lazyPage(() => import('./pages/Login').then((m) => m.Login))
const Register = lazyPage(() => import('./pages/Register').then((m) => m.Register))
const Muro = lazyPage(() => import('./pages/Muro').then((m) => m.Muro))
const Profile = lazyPage(() => import('./pages/Profile').then((m) => m.Profile))
const TeamsList = lazyPage(() => import('./pages/TeamsList').then((m) => m.TeamsList))
const TeamsNew = lazyPage(() => import('./pages/TeamsNew').then((m) => m.TeamsNew))
// SCRUM-230: TeamDetailRoute ya difiere TeamDetail con su propio Suspense (fallback Pizarra).
const TeamDetailRoute = lazyPage(() => import('./pages/TeamDetailRoute').then((m) => m.TeamDetailRoute))
const Venues = lazyPage(() => import('./pages/Venues').then((m) => m.Venues))
const NewVenue = lazyPage(() => import('./pages/NewVenue').then((m) => m.NewVenue))
const VenueDetail = lazyPage(() => import('./pages/VenueDetail').then((m) => m.VenueDetail))
const EditVenue = lazyPage(() => import('./pages/EditVenue').then((m) => m.EditVenue))
const Matches = lazyPage(() => import('./pages/Matches').then((m) => m.Matches))
const NewMatch = lazyPage(() => import('./pages/NewMatch').then((m) => m.NewMatch))
const MatchDetail = lazyPage(() => import('./pages/MatchDetail').then((m) => m.MatchDetail))
const MatchClosure = lazyPage(() => import('./pages/MatchClosure').then((m) => m.MatchClosure))
const PostDetail = lazyPage(() => import('./pages/PostDetail').then((m) => m.PostDetail))
const Notifications = lazyPage(() => import('./pages/Notifications').then((m) => m.Notifications))
const TeamInvite = lazyPage(() => import('./pages/TeamInvite').then((m) => m.TeamInvite))
const Invite = lazyPage(() => import('./pages/Invite').then((m) => m.Invite))
// SCRUM-203: la pizarra táctica; Three.js baja aparte, con import() dentro de Cancha3D.
const TeamFormation = lazyPage(() => import('./pages/TeamFormation').then((m) => m.TeamFormation))
const Availability = lazyPage(() => import('./pages/Availability').then((m) => m.Availability))
const VenuePrice = lazyPage(() => import('./pages/VenuePrice').then((m) => m.VenuePrice))
const MatchAttendance = lazyPage(() =>
  import('./pages/MatchAttendance').then((m) => m.MatchAttendance),
)
const MatchCallupRoute = lazyPage(() =>
  import('./pages/MatchCallupRoute').then((m) => m.MatchCallupRoute),
)

/** Ruta privada: pantalla detrás de `RequireAuth` y tono de su carga de sesión. */
export interface ProtectedRouteDef {
  path: string
  page: ReactElement
  tone: RequireAuthTone
}

/**
 * SCRUM-137: `tone` = fondo de la carga de sesión, igual al de la pantalla (Pizarra en carbón,
 * Multicancha en losa), para que la recarga no muestre un destello de otro color.
 * SCRUM-150: la tabla se exporta para que `router.test.tsx` compare cada `tone` con el fondo
 * real de su pantalla; al migrar una pantalla a Pizarra hay que cambiar su `tone` aquí.
 */
export const PROTECTED_ROUTES: readonly ProtectedRouteDef[] = [
  { path: ROUTES.muro, page: <Muro />, tone: 'pizarra' },
  { path: ROUTES.muroPost, page: <PostDetail />, tone: 'pizarra' },
  { path: ROUTES.notifications, page: <Notifications />, tone: 'pizarra' },
  { path: ROUTES.profile, page: <Profile />, tone: 'pizarra' },
  { path: ROUTES.availability, page: <Availability />, tone: 'pizarra' },
  { path: ROUTES.teams, page: <TeamsList />, tone: 'pizarra' },
  { path: ROUTES.teamsNew, page: <TeamsNew />, tone: 'pizarra' },
  { path: ROUTES.teamDetail, page: <TeamDetailRoute />, tone: 'pizarra' },
  { path: ROUTES.teamInvite, page: <TeamInvite />, tone: 'pizarra' },
  { path: ROUTES.teamFormation, page: <TeamFormation />, tone: 'pizarra' },
  { path: ROUTES.venues, page: <Venues />, tone: 'pizarra' },
  { path: ROUTES.venuesNew, page: <NewVenue />, tone: 'losa' },
  { path: ROUTES.venueDetail, page: <VenueDetail />, tone: 'pizarra' },
  { path: ROUTES.venueEdit, page: <EditVenue />, tone: 'losa' },
  { path: ROUTES.venuePrice, page: <VenuePrice />, tone: 'pizarra' },
  { path: ROUTES.matches, page: <Matches />, tone: 'pizarra' },
  { path: ROUTES.matchesNew, page: <NewMatch />, tone: 'pizarra' },
  { path: ROUTES.matchDetail, page: <MatchDetail />, tone: 'pizarra' },
  { path: ROUTES.matchResult, page: <MatchClosure />, tone: 'pizarra' },
  { path: ROUTES.matchAttendance, page: <MatchAttendance />, tone: 'pizarra' },
  { path: ROUTES.matchCallup, page: <MatchCallupRoute />, tone: 'pizarra' },
]

/**
 * SCRUM-190: baja los chunks de todas las páginas. Lo usa el setup de Vitest (src/test/setup.ts)
 * para que los tests pinten cada página en el primer render, como antes del code-splitting; el
 * camino diferido (fallback, error y reintento) lo prueba RouteBoundary.test.tsx.
 */
export function preloadAllRoutes(): Promise<unknown[]> {
  const lazyPages = [
    Login,
    Register,
    Muro,
    Profile,
    TeamsList,
    TeamsNew,
    TeamDetailRoute,
    Venues,
    NewVenue,
    VenueDetail,
    EditVenue,
    Matches,
    NewMatch,
    MatchDetail,
    MatchClosure,
    PostDetail,
    Notifications,
    TeamInvite,
    TeamFormation,
    Invite,
    Availability,
    VenuePrice,
    MatchAttendance,
    MatchCallupRoute,
  ]
  return Promise.all([...lazyPages.map((page) => page.preload()), preloadNewMatchPieces()])
}

function protectedRoute({ path, page, tone }: ProtectedRouteDef) {
  return {
    path,
    element: (
      <>
        {/* Pide el chunk al entrar, en paralelo con la carga de sesión (no al terminar el refresh). */}
        <PreloadPage page={page} />
        <RequireAuth tone={tone}>
          <RouteBoundary tone={tone}>{page}</RouteBoundary>
        </RequireAuth>
      </>
    ),
  }
}

const pages = [
  { path: ROUTES.home, element: <Home /> },
  // Login y registro: Pizarra (AuthLayout pinta `.pz-app` sobre carbón).
  {
    path: ROUTES.login,
    element: (
      <RouteBoundary tone="pizarra">
        <Login />
      </RouteBoundary>
    ),
  },
  {
    path: ROUTES.register,
    element: (
      <RouteBoundary tone="pizarra">
        <Register />
      </RouteBoundary>
    ),
  },
  /** SCRUM-194: invitación por enlace, pública (sin RequireAuth). Pizarra. */
  {
    path: ROUTES.invite,
    element: (
      <RouteBoundary tone="pizarra">
        <Invite />
      </RouteBoundary>
    ),
  },
  ...PROTECTED_ROUTES.map(protectedRoute),
  { path: '*', element: <RouteBoundary tone="pizarra"><NotFound /></RouteBoundary> },
]

/** SCRUM-54: todas las páginas cuelgan de AppShell (page_view + banner de cookies). */
export const routes = [{ element: <AppShell />, children: pages }]

export const router = createBrowserRouter(routes)
