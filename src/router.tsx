import { Navigate, createBrowserRouter } from 'react-router-dom'
import type { ReactElement } from 'react'
import { AppShell } from './analytics/AppShell'
import { RequireAuth, type RequireAuthTone } from './components/RequireAuth'
import { ROUTES } from './constants/routes'
import { Availability } from './pages/Availability'
import { EditVenue } from './pages/EditVenue'
import { Home } from './pages/Home'
import { Invite } from './pages/Invite'
import { Login } from './pages/Login'
import { MatchAttendance } from './pages/MatchAttendance'
import { MatchCallupRoute } from './pages/MatchCallupRoute'
import { MatchClosure } from './pages/MatchClosure'
import { MatchDetail } from './pages/MatchDetail'
import { Matches } from './pages/Matches'
import { Muro } from './pages/Muro'
import { NewMatch } from './pages/NewMatch'
import { NewVenue } from './pages/NewVenue'
import { Notifications } from './pages/Notifications'
import { PostDetail } from './pages/PostDetail'
import { Profile } from './pages/Profile'
import { Register } from './pages/Register'
import { TeamDetailRoute } from './pages/TeamDetailRoute'
import { TeamInvite } from './pages/TeamInvite'
import { TeamsList } from './pages/TeamsList'
import { TeamsNew } from './pages/TeamsNew'
import { VenueDetail } from './pages/VenueDetail'
import { VenuePrice } from './pages/VenuePrice'
import { Venues } from './pages/Venues'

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

function protectedRoute({ path, page, tone }: ProtectedRouteDef) {
  return { path, element: <RequireAuth tone={tone}>{page}</RequireAuth> }
}

const pages = [
  { path: ROUTES.home, element: <Home /> },
  { path: ROUTES.login, element: <Login /> },
  { path: ROUTES.register, element: <Register /> },
  /** SCRUM-194: invitación por enlace, pública (sin RequireAuth). */
  { path: ROUTES.invite, element: <Invite /> },
  ...PROTECTED_ROUTES.map(protectedRoute),
  { path: '*', element: <Navigate to={ROUTES.home} replace /> },
]

/** SCRUM-54: todas las páginas cuelgan de AppShell (page_view + banner de cookies). */
export const routes = [{ element: <AppShell />, children: pages }]

export const router = createBrowserRouter(routes)
