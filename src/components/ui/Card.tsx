import type { HTMLAttributes, ReactNode } from 'react'
import { CARD_CLASS } from './styles'

export interface CardProps extends HTMLAttributes<HTMLElement> {
  as?: 'div' | 'section' | 'article' | 'header'
  children: ReactNode
}

/** Card "pintada" (blanca, radio 6px, sombra seca de 2px). */
export function Card({ as: Tag = 'div', className = '', children, ...rest }: CardProps) {
  return (
    <Tag className={`${CARD_CLASS}${className ? ` ${className}` : ''}`} {...rest}>
      {children}
    </Tag>
  )
}
