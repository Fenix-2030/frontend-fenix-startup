import { createContext, useContext } from 'react'

export interface ToastContextValue {
  showToast: (message: string) => void
}

export const ToastContext = createContext<ToastContextValue | null>(null)

export function useToast(): ToastContextValue {
  const value = useContext(ToastContext)
  if (value === null) {
    throw new Error('useToast debe usarse dentro de <ToastProvider>')
  }
  return value
}
