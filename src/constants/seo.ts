import { ROUTES } from './routes'

/** SCRUM-186 · Título y descripción (≤ 160 caracteres) de cada ruta pública, en la voz de Fénix. */
export interface PublicPageSeo {
  path: string
  title: string
  description: string
}

export const SEO_HOME: PublicPageSeo = {
  path: ROUTES.home,
  title: 'Fénix · Arma tu equipo y consigue partido',
  description:
    'Junta a tu equipo, encuentra cancha en tu comuna y propón amistosos de fútbol y básquetbol a otros equipos. Sin perseguir a nadie por WhatsApp.',
}

export const SEO_LOGIN: PublicPageSeo = {
  path: ROUTES.login,
  title: 'Entrar a Fénix',
  description: 'Entra a Fénix para ver tus equipos y tus partidos, y proponer amistosos a otros equipos de tu comuna.',
}

export const SEO_REGISTER: PublicPageSeo = {
  path: ROUTES.register,
  title: 'Crear cuenta en Fénix',
  description: 'Crea tu cuenta en Fénix: arma tu equipo, encuentra cancha en tu comuna y consigue rival para tu próximo amistoso.',
}

export const PUBLIC_PAGES_SEO: readonly PublicPageSeo[] = [SEO_HOME, SEO_LOGIN, SEO_REGISTER]

/** Imagen para Open Graph / Twitter: la mejor disponible hoy (no hay imagen social dedicada). */
export const SOCIAL_IMAGE_PATH = '/favicon.svg'
