import { useEffect, useId, useRef, useState } from 'react'
import { track } from '../../analytics/events'
import {
  CARTEL_FORMATS,
  CARTEL_FORMAT_LABELS,
  CARTEL_SIZES,
  cartelAlt,
  cartelFileName,
  cartelShareText,
} from './cartelData'
import type { CartelData, CartelFormat } from './cartelData'
import { browserCartelEnv, renderCartels } from './renderCartel'
import type { CartelBlobs, CartelEnv } from './renderCartel'
import { canShareFiles, shareOrDownload } from './shareCartel'
import type { ShareOutcome } from './shareCartel'
import './cartel.css'

type ShareNavigator = Partial<Pick<Navigator, 'share' | 'canShare'>>

type GenState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; blobs: CartelBlobs; urls: Record<CartelFormat, string>; shareable: boolean }

const ANNOUNCEMENTS: Record<ShareOutcome, string> = {
  shared: 'Cartel compartido.',
  downloaded: 'Cartel descargado.',
  cancelled: 'No se compartió el cartel.',
}
/** SCRUM-129: si compartir/descargar lanza, se avisa y el botón queda usable. */
export const SHARE_ERROR_ANNOUNCEMENT = 'No pudimos compartir el cartel. Intenta de nuevo.'

function pngFile(blobs: CartelBlobs, format: CartelFormat): File {
  return new File([blobs[format]], cartelFileName(format), { type: 'image/png' })
}

export interface CartelPanelProps {
  /** Datos públicos del partido; el padre remonta el panel (`key`) si cambian. */
  data: CartelData
  env?: CartelEnv
  nav?: ShareNavigator
}

/**
 * SCRUM-81 · "Tu cartel del partido" en el detalle de un `confirmado` (SPEC SCRUM-78 §1 y §4).
 * El cartel se genera al montar (una vez por partido) para que "Compartir cartel" abra el menú
 * nativo dentro del gesto del usuario, sin esperas que lo invaliden.
 */
export function CartelPanel({ data, env = browserCartelEnv, nav = navigator }: CartelPanelProps) {
  const [cartel] = useState(data)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<GenState>({ status: 'loading' })
  const [format, setFormat] = useState<CartelFormat>('post')
  const [busy, setBusy] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const groupName = useId()
  const actionRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let active = true
    let urls: string[] = []
    renderCartels(cartel, env)
      .then((blobs) => {
        if (!active) {
          return
        }
        const byFormat = { post: URL.createObjectURL(blobs.post), story: URL.createObjectURL(blobs.story) }
        urls = [byFormat.post, byFormat.story]
        setState({ status: 'ready', blobs, urls: byFormat, shareable: canShareFiles(pngFile(blobs, 'post'), nav) })
      })
      .catch(() => {
        if (active) {
          setState({ status: 'error' })
        }
      })
    return () => {
      active = false
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [cartel, env, nav, attempt])

  async function share(blobs: CartelBlobs): Promise<void> {
    if (busy) {
      return
    }
    setBusy(true)
    setAnnouncement('')
    try {
      const outcome = await shareOrDownload(pngFile(blobs, format), cartelShareText(cartel, window.location.origin), nav)
      if (outcome !== 'cancelled') {
        track({ name: 'cartel_compartido', params: { method: outcome === 'shared' ? 'share' : 'download', format } })
      }
      setAnnouncement(ANNOUNCEMENTS[outcome])
    } catch {
      setAnnouncement(SHARE_ERROR_ANNOUNCEMENT)
    } finally {
      // SCRUM-129: `busy` se libera siempre y el foco vuelve al botón (el menú nativo puede soltarlo).
      setBusy(false)
      actionRef.current?.focus()
    }
  }

  const size = CARTEL_SIZES[format]

  return (
    <section className="pzk" aria-labelledby="cartel-title">
      <h2 id="cartel-title" className="pzk-title">
        Tu cartel del partido
      </h2>

      <fieldset className="pzk-formats">
        <legend className="pzc-sr">Formato del cartel</legend>
        {CARTEL_FORMATS.map((option) => (
          <label key={option} className="pzk-format">
            <input
              type="radio"
              name={groupName}
              value={option}
              checked={format === option}
              onChange={() => setFormat(option)}
            />
            <span>{CARTEL_FORMAT_LABELS[option]}</span>
          </label>
        ))}
      </fieldset>

      {state.status === 'ready' ? (
        <>
          <img
            className="pzk-preview"
            data-format={format}
            src={state.urls[format]}
            alt={cartelAlt(cartel)}
            width={size.width}
            height={size.height}
          />
          {/* aria-disabled (no `disabled`): mientras comparte, el botón conserva el foco (SCRUM-129). */}
          <button
            ref={actionRef}
            type="button"
            className="pzc-secondary pzk-action"
            aria-disabled={busy || undefined}
            onClick={() => void share(state.blobs)}
          >
            {state.shareable ? 'Compartir cartel' : 'Descargar cartel'}
          </button>
        </>
      ) : null}

      {state.status === 'loading' ? (
        <>
          <div className="pzk-preview pzk-preview--loading" data-format={format} aria-hidden="true" />
          <p className="pzk-hint">Preparando tu cartel…</p>
        </>
      ) : null}

      {state.status === 'error' ? (
        <div role="alert" className="pzd-notice">
          <p>No pudimos crear el cartel. Intenta de nuevo.</p>
          <button
            type="button"
            className="pzc-secondary pzk-action"
            onClick={() => {
              setState({ status: 'loading' })
              setAttempt((value) => value + 1)
            }}
          >
            Reintentar
          </button>
        </div>
      ) : null}

      <p role="status" aria-live="polite" className="pzc-sr">
        {announcement}
      </p>
    </section>
  )
}
