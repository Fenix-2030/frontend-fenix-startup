/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string
  /** SCRUM-14: client ID web de Google (público). Vacío = sin botón de Google. */
  readonly VITE_GOOGLE_CLIENT_ID?: string
  /** SCRUM-54: ID del contenedor de Google Tag Manager (GTM-XXXX). Vacío = sin medición. */
  readonly VITE_GTM_ID?: string
  /** SCRUM-186: origen público del sitio (https://dominio, sin slash final) para canonical, og:* y sitemap. Vacío = se omiten. */
  readonly VITE_SITE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
