import { Navigate, createBrowserRouter } from 'react-router-dom'
import type { ReactElement } from 'react'
import { AppShell } from './analytics/AppShell'
import { RequireAuth, type RequireAuthTone } from './components/RequireAuth'
import { ROUTES } from './constants/routes'
import { EditVenue } from './pages/EditVenue'
import { Home } from './pages/Home'
import { Login } from './pages/Login'
import { MatchDetail } from './pages/MatchDetail'
import { Matches } from './pages/Matches'
import { NewMatch } from './pages/NewMatch'
import { NewVenue } from './pages/NewVenue'
import { Profile } from './pages/Profile'
import { Register } from './pages/Register'
import { TeamDetail } from './pages/TeamDetail'
import { TeamsList } from './pages/TeamsList'
import { TeamsNew } from './pages/TeamsNew'
import { VenueDetail } from './pages/VenueDetail'
import { Venues } from './pages/Venues'

/**
 * SCRUM-137: `tone` = fondo de la carga de sesión, igual al de la pantalla (Pizarra en carbón,
 * Multicancha en losa), para que la recarga no muestre un destello de otro color.
 */
function protectedRoute(path: string, page: ReactElement, tone: RequireAuthTone) {
  return { path, element: <RequireAuth tone={tone}>{page}</RequireAuth> }
}

const pages = [
  { path: ROUTES.home, element: <Home /> },
  { path: ROUTES.login, element: <Login /> },
  { path: ROUTES.register, element: <Register /> },
  protectedRoute(ROUTES.profile, <Profile />, 'losa'),
  protectedRoute(ROUTES.teams, <TeamsList />, 'losa'),
  protectedRoute(ROUTES.teamsNew, <TeamsNew />, 'losa'),
  protectedRoute(ROUTES.teamDetail, <TeamDetail />, 'losa'),
  protectedRoute(ROUTES.venues, <Venues />, 'pizarra'),
  protectedRoute(ROUTES.venuesNew, <NewVenue />, 'losa'),
  protectedRoute(ROUTES.venueDetail, <VenueDetail />, 'pizarra'),
  protectedRoute(ROUTES.venueEdit, <EditVenue />, 'losa'),
  protectedRoute(ROUTES.matches, <Matches />, 'pizarra'),
  protectedRoute(ROUTES.matchesNew, <NewMatch />, 'pizarra'),
  protectedRoute(ROUTES.matchDetail, <MatchDetail />, 'pizarra'),
  { path: '*', element: <Navigate to={ROUTES.home} replace /> },
]

/** SCRUM-54: todas las páginas cuelgan de AppShell (page_view + banner de cookies). */
export const routes = [{ element: <AppShell />, children: pages }]

export const router = createBrowserRouter(routes)
