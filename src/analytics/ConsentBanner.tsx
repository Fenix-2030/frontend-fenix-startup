import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { buttonClass } from '../components/ui/styles'
import { OPEN_CONSENT_EVENT, readConsent, saveConsent } from './consent'
import type { ConsentChoice } from './consent'
import { isAnalyticsEnabled } from './gtm'

/**
 * SCRUM-54 · Banner de cookies. Aparece si la app mide (VITE_GTM_ID) y la
 * persona todavía no eligió (o la elección venció). "Aceptar" y "Rechazar"
 * tienen el mismo peso visual. No bloquea la página ni roba el foco.
 */
export function ConsentBanner() {
  const enabled = isAnalyticsEnabled()
  const [open, setOpen] = useState(() => enabled && readConsent() === null)

  useEffect(() => {
    if (!enabled) return undefined
    const reopen = () => setOpen(true)
    window.addEventListener(OPEN_CONSENT_EVENT, reopen)
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, reopen)
  }, [enabled])

  // SCRUM-86 (AC-4): mientras está abierto publica su alto en `--fx-consent-h` y deja al final de
  // la página un espacio igual, para que el banner fijo nunca tape lo último (p. ej. los CTA del
  // cierre de la landing a 320 px). Solo layout: no toca la elección ni el consentimiento.
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!open || !el) return undefined
    const root = document.documentElement
    const publish = () => root.style.setProperty('--fx-consent-h', `${Math.ceil(el.getBoundingClientRect().height)}px`)
    publish()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(publish) : null
    ro?.observe(el)
    return () => {
      ro?.disconnect()
      root.style.removeProperty('--fx-consent-h')
    }
  }, [open])

  if (!open) return null

  function choose(choice: ConsentChoice) {
    saveConsent(choice)
    setOpen(false)
  }

  return (
    <>
      <div aria-hidden="true" data-consent-spacer style={{ height: 'var(--fx-consent-h, 0px)' }} />
      <section
        ref={ref}
        aria-label="Cookies"
        className="fixed inset-x-0 bottom-0 z-50 border-t-4 border-linea bg-asfalto text-white"
        style={{
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          paddingLeft: 'env(safe-area-inset-left, 0px)',
          paddingRight: 'env(safe-area-inset-right, 0px)',
        }}
      >
        {/* SCRUM-86: en mobile, más compacto (mismo texto, botones de 44 px); desde sm, igual que antes. */}
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-6 sm:px-6 sm:py-4">
          <p className="min-w-0 flex-1 text-[13px] leading-snug text-borde sm:text-sm">
            <strong className="text-sm text-white sm:block sm:text-base">
              Cookies en Fénix<span className="sm:hidden">.</span>
            </strong>{' '}
            Usamos cookies para medir cómo se usa la app (Google Analytics) y para saber si nuestros anuncios funcionan (Meta).
            Solo se activan si aceptas. Puedes cambiarlo cuando quieras en &quot;Preferencias de cookies&quot;.
          </p>
          <div className="sobre-asfalto grid shrink-0 grid-cols-2 gap-2 sm:flex">
            <button type="button" className={buttonClass('quiet')} onClick={() => choose('rejected')}>
              Rechazar
            </button>
            <button type="button" className={buttonClass('primary')} onClick={() => choose('accepted')}>
              Aceptar
            </button>
          </div>
        </div>
      </section>
    </>
  )
}

/** Enlace para volver a elegir. No aparece si la app no mide. */
export function CookieSettingsButton({
  className = '',
  variant,
}: {
  className?: string
  /** SCRUM-134: `pizarra` = enlace `.pzl-link` (pantallas Pizarra); sin valor, el estilo anterior. */
  variant?: 'pizarra'
}) {
  if (!isAnalyticsEnabled()) return null
  return (
    <button
      type="button"
      className={`${variant === 'pizarra' ? 'pzl-link' : buttonClass('link')} ${className}`}
      onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))}
    >
      Preferencias de cookies
    </button>
  )
}
