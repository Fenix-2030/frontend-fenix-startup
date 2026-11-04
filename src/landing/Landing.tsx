import { Component, Suspense, lazy, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { LandingFinalCta, LandingFooter } from './Closing'
import { HeroPizarra } from './pizarra/HeroPizarra'
import './demoSlot.css'

/** SCRUM-72: la demo "Arma tu equipo" va en su propio chunk y se pide cerca del viewport. */
const ArmaTuEquipo = lazy(() => import('./armaTuEquipo/ArmaTuEquipo'))

/**
 * Si el chunk de la demo no carga (deploy que retiró el hash viejo, red inestable), la landing
 * sigue en pie: se quita el hueco de la demo y nada más. Sin esto, el rechazo de `lazy()`
 * desmontaría toda la página, hero incluido.
 */
export class DemoBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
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
        <DemoBoundary>
          {/* El alto se reserva en el contenedor (demoSlot.css): la carga del chunk no mueve nada. */}
          <div ref={demoRef} className="pz pz-demo-slot" data-testid="demo-slot">
            {demoNear ? (
              <Suspense fallback={null}>
                <ArmaTuEquipo />
              </Suspense>
            ) : null}
          </div>
        </DemoBoundary>
        <LandingFinalCta />
      </main>
      <LandingFooter />
    </div>
  )
}
