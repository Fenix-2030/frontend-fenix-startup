import { Navigate, createBrowserRouter } from 'react-router-dom'
import { ROUTES } from './constants/routes'
import { Home } from './pages/Home'

export const router = createBrowserRouter([
  { path: ROUTES.home, element: <Home /> },
  { path: '*', element: <Navigate to={ROUTES.home} replace /> },
])
