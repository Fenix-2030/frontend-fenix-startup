import { useCallback } from 'react'
import { useAuth } from '../context/auth-context'
import { ApiError } from '../services/api'

/**
 * AC-F9: un 401 en cualquier llamada de equipos limpia la sesión en memoria;
 * el guard RequireAuth redirige automáticamente al login. Devuelve true si el
 * error fue un 401 (para que la pantalla detenga su flujo de error local).
 */
export function useLogoutOn401(): (error: unknown) => boolean {
  const { logout } = useAuth()
  return useCallback(
    (error: unknown): boolean => {
      if (error instanceof ApiError && error.status === 401) {
        void logout()
        return true
      }
      return false
    },
    [logout],
  )
}
