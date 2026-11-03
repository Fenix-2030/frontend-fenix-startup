import { MotionConfig } from 'motion/react'
import { LandingFinalCta, LandingFooter } from './Closing'
import { LandingHowItWorks } from './HowItWorks'
import { LandingMatchShowcase } from './MatchShowcase'
import { ScrollProgress } from './motionParts'
import { HeroPizarra } from './pizarra/HeroPizarra'
import './landing.css'

/**
 * Landing pública (SCRUM-53): lo que ve en "/" quien no tiene sesión.
 * Hero "Pizarra" desde SCRUM-67.
 * `reducedMotion="user"` respeta "reducir movimiento" del sistema en toda la página.
 */
export function Landing() {
  return (
    <MotionConfig reducedMotion="user">
      <div className="landing">
        <ScrollProgress />
        <HeroPizarra />
        <main>
          <LandingHowItWorks />
          <LandingMatchShowcase />
          <LandingFinalCta />
        </main>
        <LandingFooter />
      </div>
    </MotionConfig>
  )
}
