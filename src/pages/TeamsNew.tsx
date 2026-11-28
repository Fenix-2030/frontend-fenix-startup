import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { track } from '../analytics/events'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LoadingSkeleton } from '../components/LoadingSkeleton'
import { TeamForm } from '../components/TeamForm'
import type { TeamFormValues } from '../components/TeamForm'
import { DEFAULT_TEAM_FORMAT } from '../constants/formats'
import { ROUTES, teamDetailPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import type { Comuna } from '../services/comunas'
import { createTeam } from '../services/teams'
import type { CreateTeamPayload } from '../services/teams'
import { getMe } from '../services/users'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/desafios/lanzar.css'
import '../features/equipos/equipos.css'

const TITLE_ID = 'team-new-title'

/**
 * Pantalla 2: "Crear equipo" en Pizarra (SCRUM-221, artboard `Crear-Equipo`): nombre · deporte ·
 * "¿Qué juegan?" (F5 / F7 / F11, solo fútbol, F7 preseleccionada) · comunas.
 * Las comunas vienen precargadas con las del usuario (contexto o GET /users/me).
 * Si quedan vacías se omite `comunaIds` y el BE copia las del capitán.
 * `format` viaja solo con fútbol (CONTRATO de gestión deportiva §1). El logo ya no se pide aquí
 * (el artboard no lo trae): se crea sin logo y se agrega desde "Editar equipo".
 */
export function TeamsNew() {
  const { accessToken, user, updateUser } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const navigate = useNavigate()
  const contextComunas = user?.comunas
  // null = todavía cargando las comunas del usuario para precargar.
  const [fetchedComunas, setFetchedComunas] = useState<Comuna[] | null>(null)
  const prefill = contextComunas ?? fetchedComunas

  useEffect(() => {
    if (contextComunas !== undefined || accessToken === null) {
      return undefined
    }
    const controller = new AbortController()
    getMe(accessToken, controller.signal)
      .then((me) => {
        if (!controller.signal.aborted) {
          updateUser(me)
          setFetchedComunas(me.comunas)
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) {
          return
        }
        // Sin precarga: el form arranca vacío y el BE copia las comunas del capitán.
        setFetchedComunas([])
      })
    return () => controller.abort()
  }, [contextComunas, accessToken, logoutOn401, updateUser])

  async function handleSubmit(values: TeamFormValues) {
    if (accessToken === null) {
      return
    }
    const payload: CreateTeamPayload = { name: values.name, sport: values.sport, logoUrl: values.logoUrl }
    if (values.comunaIds.length > 0) {
      payload.comunaIds = values.comunaIds
    }
    if (values.format !== null) {
      payload.format = values.format
    }
    const team = await createTeam(accessToken, payload)
    track({ name: 'create_team', params: { sport: values.sport } })
    navigate(teamDetailPath(team.id), { replace: true })
  }

  return (
    <main className="pz-app pzc" aria-labelledby={TITLE_ID}>
      <div className="pze-new">
        <header className="pze-new__head">
          <Link to={ROUTES.teams} aria-label="Volver a Mis equipos" className="pze-backsq">
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </Link>
          <div>
            <p className="pzc-eyebrow">Nuevo equipo</p>
            <p className="pze-new__step">Paso 1 de 1</p>
          </div>
        </header>
        <h1 id={TITLE_ID} className="pzl-title pze-new__title">
          Arma tu <span className="pze-accent">equipo</span>
        </h1>
        {prefill === null ? (
          <LoadingSkeleton label="Cargando formulario" layout="form" />
        ) : (
          <TeamForm
            variant="pizarra"
            initialValues={{
              name: '',
              sport: 'futbol',
              logoUrl: '',
              comunaIds: prefill.map((comuna) => comuna.id),
              format: DEFAULT_TEAM_FORMAT,
            }}
            knownComunas={prefill}
            comunasHint={
              prefill.length > 0
                ? 'Precargamos las comunas de tu perfil. Si no eliges ninguna, usamos esas.'
                : undefined
            }
            onSubmit={handleSubmit}
            submitLabel="Crear equipo"
            submittingLabel="Creando…"
            fallbackError="No pudimos crear el equipo. Intenta de nuevo en unos minutos."
          />
        )}
      </div>
    </main>
  )
}
