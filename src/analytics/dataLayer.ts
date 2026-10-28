/**
 * SCRUM-54 · Acceso al `dataLayer` de Google Tag Manager.
 * Todo lo que la app mide pasa por acá; si GTM no está configurado los pushes
 * quedan en memoria y no salen del navegador.
 */
type DataLayerEntry = Record<string, unknown> | IArguments

declare global {
  interface Window {
    dataLayer?: DataLayerEntry[]
  }
}

export function dataLayer(): DataLayerEntry[] {
  window.dataLayer = window.dataLayer ?? []
  return window.dataLayer
}

export function pushDataLayer(entry: Record<string, unknown>): void {
  dataLayer().push(entry)
}

/**
 * Equivalente a `gtag()`: GTM solo reconoce los comandos (`consent`, `set`)
 * si llegan como objeto `arguments`, no como array.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- los parámetros se leen vía `arguments`
export function gtag(..._args: unknown[]): void {
  // eslint-disable-next-line prefer-rest-params
  dataLayer().push(arguments)
}
