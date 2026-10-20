import { Navigate, createBrowserRouter } from 'react-router-dom'
import { RequireAuth } from './components/RequireAuth'
import { ROUTES } from './constants/routes'
import { Home } from './pages/Home'
import { Login } from './pages/Login'
import { Register } from './pages/Register'
import { TeamDetail } from './pages/TeamDetail'
import { TeamsList } from './pages/TeamsList'
import { TeamsNew } from './pages/TeamsNew'

export const routes = [
  { path: ROUTES.home, element: <Home /> },
  { path: ROUTES.login, element: <Login /> },
  { path: ROUTES.register, element: <Register /> },
  {
    path: ROUTES.teams,
    element: (
      <RequireAuth>
        <TeamsList />
      </RequireAuth>
    ),
  },
  {
    path: ROUTES.teamsNew,
    element: (
      <RequireAuth>
        <TeamsNew />
      </RequireAuth>
    ),
  },
  {
    path: ROUTES.teamDetail,
    element: (
      <RequireAuth>
        <TeamDetail />
      </RequireAuth>
    ),
  },
  { path: '*', element: <Navigate to={ROUTES.home} replace /> },
]

export const router = createBrowserRouter(routes)
