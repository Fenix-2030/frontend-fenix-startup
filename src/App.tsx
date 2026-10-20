import { RouterProvider } from 'react-router-dom'
import { AuthProvider } from './context/AuthProvider'
import { router } from './router'

export function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  )
}
