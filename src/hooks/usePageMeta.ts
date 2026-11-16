import { useEffect } from 'react'
import { SOCIAL_IMAGE_PATH } from '../constants/seo'
import { absoluteUrl } from '../utils/siteUrl'

export interface PageMeta {
  /** `document.title`. */
  title?: string
  /** `<meta name="description">`. */
  description?: string
  /** Ruta pública (`/login`): con `VITE_SITE_URL` produce `canonical` y `og:url` absolutos. */
  path?: string
  /** `<meta name="robots" content="noindex, nofollow">` mientras la pantalla esté montada. */
  noindex?: boolean
  /** Open Graph + Twitter Card (landing). Necesita `title` y `description`. */
  social?: boolean
}

/** Pone o quita un atributo y devuelve cómo dejar el nodo como estaba. */
function applyTag(selector: string, create: () => HTMLElement, attrs: Record<string, string>): () => void {
  const existing = document.head.querySelector<HTMLElement>(selector)
  const el = existing ?? create()
  const previous = Object.fromEntries(Object.keys(attrs).map((k) => [k, el.getAttribute(k)]))
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!existing) document.head.appendChild(el)
  return () => {
    if (!existing) {
      el.remove()
      return
    }
    for (const [k, v] of Object.entries(previous)) {
      if (v === null) el.removeAttribute(k)
      else el.setAttribute(k, v)
    }
  }
}

function metaTag(attr: 'name' | 'property', key: string, content: string): () => void {
  return applyTag(
    `meta[${attr}="${key}"]`,
    () => {
      const el = document.createElement('meta')
      el.setAttribute(attr, key)
      return el
    },
    { content },
  )
}

function linkCanonical(href: string): () => void {
  return applyTag('link[rel="canonical"]', () => {
    const el = document.createElement('link')
    el.setAttribute('rel', 'canonical')
    return el
  }, { href })
}

/**
 * SCRUM-186 · Metadatos del `<head>` por ruta en una SPA, sin dependencias. Al desmontar la
 * pantalla deja el `<head>` como estaba (así `noindex` desaparece al volver a una pública).
 * Sin `VITE_SITE_URL` se omiten `canonical`, `og:url` y `og:image` (no hay dominio que inventar).
 */
export function usePageMeta({ title, description, path, noindex = false, social = false }: PageMeta): void {
  useEffect(() => {
    const undo: Array<() => void> = []
    const previousTitle = document.title
    if (title !== undefined) document.title = title
    if (description !== undefined) undo.push(metaTag('name', 'description', description))
    if (noindex) undo.push(metaTag('name', 'robots', 'noindex, nofollow'))

    const url = path === undefined ? null : absoluteUrl(path)
    if (url !== null) undo.push(linkCanonical(url))

    if (social && title !== undefined && description !== undefined) {
      undo.push(
        metaTag('property', 'og:title', title),
        metaTag('property', 'og:description', description),
        metaTag('property', 'og:type', 'website'),
        metaTag('property', 'og:locale', 'es_CL'),
        metaTag('name', 'twitter:card', 'summary'),
        metaTag('name', 'twitter:title', title),
        metaTag('name', 'twitter:description', description),
      )
      if (url !== null) undo.push(metaTag('property', 'og:url', url))
      const image = absoluteUrl(SOCIAL_IMAGE_PATH)
      if (image !== null) undo.push(metaTag('property', 'og:image', image), metaTag('name', 'twitter:image', image))
    }

    return () => {
      for (const restore of undo.reverse()) restore()
      document.title = previousTitle
    }
  }, [title, description, path, noindex, social])
}
