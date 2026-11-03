import { LandingFinalCta, LandingFooter } from './Closing'
import { HeroPizarra } from './pizarra/HeroPizarra'

/**
 * Landing pública (SCRUM-53): lo que ve en "/" quien no tiene sesión.
 * SCRUM-67: hero "Pizarra". SCRUM-84 (auditoría UX): una sola narrativa. El hero cuenta la
 * historia completa (Equipo → Rival → Partido → Confirmado), así que se quitaron
 * "Cómo funciona" y la tarjeta de ejemplo, que la repetían, y el cierre y el pie usan la
 * misma identidad. Orden: hero → cierre (`#empezar`) → pie.
 * El hero respeta "reducir movimiento" por su cuenta (versión estática).
 */
export function Landing() {
  return (
    <div className="landing">
      <HeroPizarra />
      <main>
        <LandingFinalCta />
      </main>
      <LandingFooter />
    </div>
  )
}
