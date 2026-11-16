import { useEffect, type ReactElement } from 'react'
import { lazyPageOf } from '../lib/lazyPage'

/**
 * SCRUM-190 · Pide el chunk de `page` al montar, sin pintarla. En las rutas privadas va junto a
 * `RequireAuth`: el chunk baja en paralelo con la carga de sesión y no después del refresh. Solo
 * se monta en la ruta privada visitada: una ruta pública no baja chunks privados.
 */
export function PreloadPage({ page }: { page: ReactElement }) {
  useEffect(() => {
    void lazyPageOf(page)?.preload()
  }, [page])
  return null
}
