import { motion, useReducedMotion, useScroll, useSpring } from 'motion/react'
import type { ReactNode } from 'react'
import { EASE_OUT } from './motionTokens'

type RevealTag = 'div' | 'li' | 'p' | 'h2' | 'header'

interface RevealProps {
  children: ReactNode
  as?: RevealTag
  delay?: number
  y?: number
  className?: string
  id?: string
}

/**
 * Revela su contenido al entrar en pantalla, una sola vez. Con "reducir
 * movimiento" el contenido arranca visible (sin opacity 0 que dependa de JS).
 */
export function Reveal({ children, as = 'div', delay = 0, y = 24, className, id }: RevealProps) {
  const reduce = useReducedMotion()
  const Tag = motion[as] as typeof motion.div
  return (
    <Tag
      id={id}
      className={className}
      initial={reduce ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={{ duration: 0.6, delay, ease: EASE_OUT }}
    >
      {children}
    </Tag>
  )
}

/** Línea amarilla de progreso de lectura, fija arriba. Decorativa. */
export function ScrollProgress() {
  const { scrollYProgress } = useScroll()
  const scaleX = useSpring(scrollYProgress, { stiffness: 300, damping: 40, restDelta: 0.001 })
  return <motion.div aria-hidden="true" className="scroll-progress" style={{ scaleX }} />
}
