/** Curva de entrada común de la landing (SCRUM-53): rápida al inicio, suave al final. */
export const EASE_OUT = [0.22, 1, 0.36, 1] as const

/** Resorte de los elementos interactivos (botones, chips de estado). */
export const SPRING = { type: 'spring', stiffness: 380, damping: 32 } as const

/** Hover/tap de los CTA. */
export const PRESS = {
  whileHover: { scale: 1.03 },
  whileTap: { scale: 0.97 },
  transition: { type: 'spring', stiffness: 400, damping: 25 },
} as const
