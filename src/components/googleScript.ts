/** URL oficial de Google Identity Services. */
export const GOOGLE_GSI_SRC = 'https://accounts.google.com/gsi/client'

let loading: Promise<void> | null = null

/**
 * Carga el script de Google Identity Services una sola vez (SCRUM-14). Solo se
 * pide en login y registro, no en el resto de la app. Si falla (bloqueador de
 * anuncios, sin red), la promesa se rechaza y se puede reintentar más tarde.
 */
export function loadGoogleScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve()
  if (loading) return loading
  loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = GOOGLE_GSI_SRC
    script.async = true
    script.defer = true
    script.onload = () => {
      if (window.google?.accounts?.id) {
        resolve()
      } else {
        script.remove()
        reject(new Error('GSI sin API'))
      }
    }
    script.onerror = () => {
      script.remove()
      reject(new Error('No se pudo cargar Google Identity Services'))
    }
    document.head.appendChild(script)
  }).catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}
