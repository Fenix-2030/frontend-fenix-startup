import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ToastContext } from './toast-context'

const TOAST_DURATION_MS = 4000

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; id: number } | null>(null)
  const nextId = useRef(0)

  const showToast = useCallback((message: string) => {
    nextId.current += 1
    setToast({ message, id: nextId.current })
  }, [])

  useEffect(() => {
    if (toast === null) {
      return undefined
    }
    const timeout = setTimeout(() => setToast(null), TOAST_DURATION_MS)
    return () => clearTimeout(timeout)
  }, [toast])

  const value = useMemo(() => ({ showToast }), [showToast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="sobre-asfalto fixed bottom-4 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 rounded-cancha border-l-4 border-linea bg-asfalto px-4 py-3 text-base font-semibold text-white shadow-pintada"
        >
          {toast.message}
        </div>
      ) : null}
    </ToastContext.Provider>
  )
}
