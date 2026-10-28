import { Navigate, createBrowserRouter } from 'react-router-dom'
import type { ReactElement } from 'react'
import { AppShell } from './analytics/AppShell'
import { RequireAuth } from './components/RequireAuth'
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

function protectedRoute(path: string, page: ReactElement) {
  return { path, element: <RequireAuth>{page}</RequireAuth> }
}

const pages = [
  { path: ROUTES.home, element: <Home /> },
  { path: ROUTES.login, element: <Login /> },
  { path: ROUTES.register, element: <Register /> },
  protectedRoute(ROUTES.profile, <Profile />),
  protectedRoute(ROUTES.teams, <TeamsList />),
  protectedRoute(ROUTES.teamsNew, <TeamsNew />),
  protectedRoute(ROUTES.teamDetail, <TeamDetail />),
  protectedRoute(ROUTES.venues, <Venues />),
  protectedRoute(ROUTES.venuesNew, <NewVenue />),
  protectedRoute(ROUTES.venueDetail, <VenueDetail />),
  protectedRoute(ROUTES.venueEdit, <EditVenue />),
  protectedRoute(ROUTES.matches, <Matches />),
  protectedRoute(ROUTES.matchesNew, <NewMatch />),
  protectedRoute(ROUTES.matchDetail, <MatchDetail />),
  { path: '*', element: <Navigate to={ROUTES.home} replace /> },
]

/** SCRUM-54: todas las páginas cuelgan de AppShell (page_view + banner de cookies). */
export const routes = [{ element: <AppShell />, children: pages }]

export const router = createBrowserRouter(routes)
