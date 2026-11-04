import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PizarraMotion } from './PizarraMotion'
import { PizarraStatic } from './PizarraStatic'
import { createDepthTracker } from './tracking'
import { useMediaQuery } from './useMediaQuery'
import './heroPizarra.css'

/** A3: con menos alto que esto (teléfono en horizontal) el recorrido no cabe: versión estática. */
export const MIN_MOTION_HEIGHT = 480

/**
 * SCRUM-67 · Hero "Pizarra" de la landing pública (dirección elegida en SCRUM-66).
 * Con "reducir movimiento", `?reduced=1` (SPEC §9; SCRUM-98 AC-3) o poca altura se
 * muestra la versión estática y el motor ni se monta.
 */
export function HeroPizarra() {
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)')
  const short = useMediaQuery(`(max-height: ${MIN_MOTION_HEIGHT - 1}px)`)
  // SCRUM-98 (AC-3): forzar la versión estática por URL (QA, demos, accesibilidad). Solo "1".
  const [params] = useSearchParams()
  const forced = params.get('reduced') === '1'
  // Un tracker por visita: cada umbral (25/50/75/100) se envía una vez.
  const [onProgress] = useState(() => createDepthTracker())
  return reduce || short || forced ? <PizarraStatic onProgress={onProgress} /> : <PizarraMotion onProgress={onProgress} />
}
