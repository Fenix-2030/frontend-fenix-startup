/**
 * SCRUM-186 · URL absoluta pública del sitio, para `canonical`, `og:url` y `og:image`.
 * El origen sale de `VITE_SITE_URL` (variable de build, sin slash final). Sin la variable no se
 * inventa ningún dominio: `absoluteUrl` devuelve `null` y el hook omite esas etiquetas.
 */
export function siteOrigin(): string | null {
  const raw = (import.meta.env.VITE_SITE_URL ?? '').trim().replace(/\/+$/, '')
  return raw === '' ? null : raw
}

/** URL absoluta de `path` (empieza con `/`), o `null` si no hay `VITE_SITE_URL`. */
export function absoluteUrl(path: string): string | null {
  const origin = siteOrigin()
  return origin === null ? null : `${origin}${path}`
}
