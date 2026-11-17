import { useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'

/**
 * SCRUM-206 (review S1) · Si la carga termina en error, el bloque conserva el alto que tenía
 * mientras cargaba (el esqueleto), así el mensaje de error no sube el contenido de abajo. Mide
 * el alto real en cada pintado de "cargando" y, al pasar a error, lo fija como `min-height`
 * antes de que el navegador pinte (layout effect). Con datos (o al volver a cargar) se quita.
 * No cambia el texto ni el diseño del error: solo deja espacio debajo.
 */
export function useKeepLoadingHeight(ref: RefObject<HTMLElement | null>, status: 'loading' | 'error' | 'ready') {
  const loadingHeight = useRef(0)

  useLayoutEffect(() => {
    const node = ref.current
    if (node === null) return
    if (status === 'error' && loadingHeight.current > 0) {
      node.style.minHeight = `${loadingHeight.current}px`
      return
    }
    node.style.minHeight = ''
    if (status === 'loading') loadingHeight.current = node.getBoundingClientRect().height
  }, [ref, status])
}
