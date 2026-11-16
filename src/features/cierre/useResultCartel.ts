import { useEffect, useRef, useState } from 'react'
import { track } from '../../analytics/events'
import { cartelFileName, cartelShareText } from '../cartel/cartelData'
import type { CartelData } from '../cartel/cartelData'
import { browserCartelEnv, renderCartels } from '../cartel/renderCartel'
import type { CartelEnv } from '../cartel/renderCartel'
import { canShareFiles, shareOrDownload } from '../cartel/shareCartel'

type ShareNavigator = Partial<Pick<Navigator, 'share' | 'canShare'>>

export type ResultCartelStatus = 'loading' | 'error' | 'ready'

export interface ResultCartel {
  status: ResultCartelStatus
  /** true si el navegador comparte archivos (menú nativo); si no, se descarga. */
  shareable: boolean
  busy: boolean
  announcement: string
  share: () => Promise<void>
  retry: () => void
}

type GenState = { key: string; status: 'error' } | { key: string; status: 'ready'; file: File; shareable: boolean }

export const CARTEL_SHARE_ERROR = 'No pudimos compartir el cartel. Intenta de nuevo.'

/**
 * SCRUM-198 · Cartel de resultado listo para compartir. Reutiliza el generador de SCRUM-81
 * (`renderCartels` + `shareOrDownload`) con los datos del resultado; el PNG (publicación 1080×1350)
 * se genera al montar para que "Compartir cartel" abra el menú nativo dentro del gesto del usuario.
 */
export function useResultCartel(
  data: CartelData | null,
  env: CartelEnv = browserCartelEnv,
  nav: ShareNavigator = navigator,
): ResultCartel {
  const [attempt, setAttempt] = useState(0)
  const [gen, setGen] = useState<GenState | null>(null)
  const [busy, setBusy] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const busyRef = useRef(false)
  const dataKey = data === null ? null : JSON.stringify(data)
  // Consulta a la que pertenece lo generado: si no coincide, se está generando.
  const key = `${dataKey}|${attempt}`

  useEffect(() => {
    if (dataKey === null) {
      return undefined
    }
    let active = true
    renderCartels(JSON.parse(dataKey) as CartelData, env)
      .then((blobs) => {
        if (active) {
          const file = new File([blobs.post], cartelFileName('post'), { type: 'image/png' })
          setGen({ key, status: 'ready', file, shareable: canShareFiles(file, nav) })
        }
      })
      .catch(() => {
        if (active) {
          setGen({ key, status: 'error' })
        }
      })
    return () => {
      active = false
    }
  }, [dataKey, key, env, nav])

  const current = gen !== null && gen.key === key ? gen : null

  async function share(): Promise<void> {
    if (busyRef.current || data === null || current === null || current.status !== 'ready') {
      return
    }
    busyRef.current = true
    setBusy(true)
    setAnnouncement('')
    try {
      const outcome = await shareOrDownload(current.file, cartelShareText(data, window.location.origin), nav)
      if (outcome !== 'cancelled') {
        track({ name: 'cartel_compartido', params: { method: outcome === 'shared' ? 'share' : 'download', format: 'post' } })
      }
      setAnnouncement(
        outcome === 'shared' ? 'Cartel compartido.' : outcome === 'downloaded' ? 'Cartel descargado.' : 'No se compartió el cartel.',
      )
    } catch {
      setAnnouncement(CARTEL_SHARE_ERROR)
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  return {
    status: current === null ? 'loading' : current.status,
    shareable: current !== null && current.status === 'ready' && current.shareable,
    busy,
    announcement,
    share,
    retry: () => setAttempt((value) => value + 1),
  }
}
