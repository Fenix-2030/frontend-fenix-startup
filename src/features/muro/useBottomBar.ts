import { useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'

/** Aire entre el borde superior de la barra fija y lo que tiene el foco (anillo de foco visible). */
const FOCUS_GAP = 8

export interface BottomBar {
  /** Alto del dock "Lanzar desafío" (la franja se apoya encima). */
  dock: number
  /** Alto de la franja "Falta el resultado" (0 si no está a la vista). */
  strip: number
}

/**
 * SCRUM-205 (UX 10795, AC-2.4) · Barra fija inferior del Muro: dock "Lanzar desafío" y, encima, la
 * franja "Falta el resultado". Mientras la página está montada:
 * - `scroll-padding-bottom` del documento = dock + franja, así el foco y `scrollIntoView` nunca
 *   dejan un elemento tapado por ellos (WCAG 2.4.11);
 * - devuelve los dos altos: el del dock ubica la franja y el de la franja se suma al final de la
 *   página (es el final del documento: no mueve nada ya pintado).
 */
export function useBottomBar(
  dockRef: RefObject<HTMLElement | null>,
  stripRef: RefObject<HTMLElement | null>,
): BottomBar {
  const [bar, setBar] = useState<BottomBar>({ dock: 0, strip: 0 })

  useLayoutEffect(() => {
    const dock = dockRef.current
    const strip = stripRef.current
    if (dock === null || strip === null) return
    const root = document.documentElement
    const previous = root.style.scrollPaddingBottom

    const update = () => {
      const next = { dock: dock.offsetHeight, strip: strip.offsetHeight }
      root.style.scrollPaddingBottom = `${next.dock + next.strip + FOCUS_GAP}px`
      setBar((current) => (current.dock === next.dock && current.strip === next.strip ? current : next))
    }
    update()

    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(dock)
    observer?.observe(strip)
    return () => {
      observer?.disconnect()
      root.style.scrollPaddingBottom = previous
    }
  }, [dockRef, stripRef])

  return bar
}
