import type { ReactNode } from 'react'
import { chipClass } from './styles'
import type { ChipTone } from './styles'

/** Chip/badge en forma de píldora. El texto siempre acompaña al color. */
export function Chip({ tone = 'neutral', className = '', children }: { tone?: ChipTone; className?: string; children: ReactNode }) {
  return <span className={`${chipClass(tone)}${className ? ` ${className}` : ''}`}>{children}</span>
}
