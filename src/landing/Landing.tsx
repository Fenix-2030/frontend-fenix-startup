import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { LandingFinalCta, LandingFooter } from './Closing'
import { HeroPizarra } from './pizarra/HeroPizarra'

/** SCRUM-72: la demo "Arma tu equipo" va en su propio chunk y se pide cerca del viewport. */
const ArmaTuEquipo = lazy(() => import('./armaTuEquipo/ArmaTuEquipo'))

/** Alto mínimo reservado para la demo (el mismo `min-height` de `.pz-demo`), así no hay salto. */
export const DEMO_MIN_HEIGHT = 640

function DemoPlaceholder() {
  return <div className="pz" style={{ minHeight: DEMO_MIN_HEIGHT }} data-testid="demo-placeholder" aria-hidden="true" />
}

/** true cuando el marcador está a menos de ~1 pantalla del viewport (sin IntersectionObserver: ya). */
function useNearViewport<T extends Element>() {
  const ref = useRef<T>(null)
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (near || !ref.current) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setNear(true)
        io.disconnect()
      }
    }, { rootMargin: '100% 0px' })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [near])
  return [ref, near] as const
}

/**
 * Landing pública (SCRUM-53): lo que ve en "/" quien no tiene sesión.
 * SCRUM-67: hero "Pizarra". SCRUM-84 (auditoría UX): una sola narrativa. El hero cuenta la
 * historia completa (Equipo → Rival → Partido → Confirmado), así que se quitaron
 * "Cómo funciona" y la tarjeta de ejemplo, que la repetían, y el cierre y el pie usan la
 * misma identidad. SCRUM-72: entre el hero y el cierre, la demo "1 · Arma tu equipo".
 * Orden: hero → demo → cierre (`#empezar`) → pie.
 * El hero y la demo respetan "reducir movimiento" por su cuenta (versión estática).
 */
export function Landing() {
  const [demoRef, demoNear] = useNearViewport<HTMLDivElement>()
  return (
    <div className="landing">
      <HeroPizarra />
      <main>
        <div ref={demoRef}>
          {demoNear ? (
            <Suspense fallback={<DemoPlaceholder />}>
              <ArmaTuEquipo />
            </Suspense>
          ) : (
            <DemoPlaceholder />
          )}
        </div>
        <LandingFinalCta />
      </main>
      <LandingFooter />
    </div>
  )
}
