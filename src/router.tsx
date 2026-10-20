import { Navigate, createBrowserRouter } from 'react-router-dom'
import { ROUTES } from './constants/routes'
import { Home } from './pages/Home'
import { Login } from './pages/Login'
import { Register } from './pages/Register'

export const routes = [
  { path: ROUTES.home, element: <Home /> },
  { path: ROUTES.login, element: <Login /> },
  { path: ROUTES.register, element: <Register /> },
  { path: '*', element: <Navigate to={ROUTES.home} replace /> },
]

export const router = createBrowserRouter(routes)
