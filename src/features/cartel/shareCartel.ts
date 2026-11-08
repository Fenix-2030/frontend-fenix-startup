/**
 * SCRUM-81 · compartir el PNG con Web Share (AC-3): con `navigator.canShare({ files })` abre el
 * menú nativo; sin soporte (desktop, navegadores sin archivos) descarga el PNG.
 */

export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled'

type ShareNavigator = Pick<Navigator, 'share' | 'canShare'>

/** true si el navegador puede compartir este archivo con el menú nativo. */
export function canShareFiles(file: File, nav: Partial<ShareNavigator> = navigator): nav is ShareNavigator {
  if (typeof nav.canShare !== 'function' || typeof nav.share !== 'function') {
    return false
  }
  try {
    return nav.canShare({ files: [file] })
  } catch {
    return false
  }
}

/** Descarga el archivo con un enlace temporal. */
export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Safari cancela la descarga si la URL se revoca en el mismo tick.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Comparte o descarga. Cerrar el menú nativo (`AbortError`) no es un error: `cancelled`.
 * Si el navegador rechaza compartir por otro motivo (p. ej. perdió el gesto del usuario),
 * descarga para que la persona igual tenga su cartel.
 */
export async function shareOrDownload(
  file: File,
  share: { title: string; text: string },
  nav: Partial<ShareNavigator> = navigator,
): Promise<ShareOutcome> {
  if (canShareFiles(file, nav)) {
    try {
      await nav.share({ files: [file], title: share.title, text: share.text })
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'cancelled'
      }
    }
  }
  downloadFile(file)
  return 'downloaded'
}
