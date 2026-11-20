import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CameraMode, Escena } from './escena'
import type { TokenView } from './formacion'

export const NO_WEBGL_TEXT =
  'Tu navegador no puede mostrar la cancha 3D. Puedes armar la formación igual con la lista de la alineación.'

export interface Cancha3DProps {
  tokens: readonly TokenView[]
  /** Cambia cuando cambian formación o formato: las fichas se animan a sus nuevos puestos. */
  layoutKey: number
  camera: CameraMode
  selected: number | null
  interactive: boolean
  label: string
  onMove: (index: number, x: number, y: number) => void
  onPick: (index: number) => void
  onPlace: (x: number, y: number) => void
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * SCRUM-203 · Contenedor React de la cancha 3D. Three.js se carga con `import()` (chunk propio)
 * recién al montar; si no hay WebGL o el chunk no baja, muestra el mensaje de respaldo y la
 * pantalla sigue funcionando con la lista. Al desmontar libera la escena.
 * El contenedor tiene alto fijo por CSS: cargar la escena no mueve nada (sin CLS).
 */
export function Cancha3D({ tokens, layoutKey, camera, selected, interactive, label, onMove, onPick, onPlace }: Cancha3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const escenaRef = useRef<Escena | null>(null)
  const [failed, setFailed] = useState(false)
  // Los callbacks cambian en cada render: la escena llama siempre a la versión actual.
  const handlers = useRef({ onMove, onPick, onPlace })
  const latest = useRef({ tokens, camera, selected })
  useLayoutEffect(() => {
    handlers.current = { onMove, onPick, onPlace }
    latest.current = { tokens, camera, selected }
  })
  const lastLayout = useRef(layoutKey)

  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null) return
    let cancelled = false
    let observer: ResizeObserver | null = null
    import('./escena')
      .then(({ createEscena }) => {
        if (cancelled) return
        const escena = createEscena(canvas, {
          interactive,
          reducedMotion: prefersReducedMotion(),
          onMove: (i, x, y) => handlers.current.onMove(i, x, y),
          onPick: (i) => handlers.current.onPick(i),
          onPlace: (x, y) => handlers.current.onPlace(x, y),
        })
        escenaRef.current = escena
        escena.setCamera(latest.current.camera)
        escena.setTokens(latest.current.tokens, false)
        escena.setSelected(latest.current.selected)
        if (typeof ResizeObserver === 'function' && canvas.parentElement) {
          observer = new ResizeObserver(() => escena.resize())
          observer.observe(canvas.parentElement)
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
      observer?.disconnect()
      escenaRef.current?.dispose()
      escenaRef.current = null
    }
  }, [interactive])

  useEffect(() => {
    const animate = lastLayout.current !== layoutKey
    lastLayout.current = layoutKey
    escenaRef.current?.setTokens(tokens, animate)
  }, [tokens, layoutKey])

  useEffect(() => {
    escenaRef.current?.setCamera(camera)
  }, [camera])

  useEffect(() => {
    escenaRef.current?.setSelected(selected)
  }, [selected])

  return (
    <div className="pzf-cancha" data-interactive={interactive ? 'true' : undefined}>
      <canvas ref={canvasRef} role="img" aria-label={label} className="pzf-cancha__canvas" hidden={failed} />
      {failed ? <p className="pzf-cancha__fallback">{NO_WEBGL_TEXT}</p> : null}
    </div>
  )
}
