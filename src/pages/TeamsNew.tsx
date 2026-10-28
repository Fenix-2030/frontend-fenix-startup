import { track } from '../analytics/events'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Spinner } from '../components/Spinner'
import { TeamForm } from '../components/TeamForm'
import { CourtHeader, Page } from '../components/ui/CourtHeader'
import { CARD_CLASS } from '../components/ui/styles'
import type { TeamFormValues } from '../components/TeamForm'
import { ROUTES, teamDetailPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import type { Comuna } from '../services/comunas'
import { createTeam } from '../services/teams'
import type { CreateTeamPayload } from '../services/teams'
import { getMe } from '../services/users'

/**
 * Pantalla 2: "Crear equipo" — nombre · deporte · logo opcional · comunas.
 * Las comunas vienen precargadas con las del usuario (contexto o GET /users/me).
 * Si quedan vacías se omite `comunaIds` y el BE copia las del capitán.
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
    const team = await createTeam(accessToken, payload)
    track({ name: 'create_team', params: { sport: values.sport } })
    navigate(teamDetailPath(team.id), { replace: true })
  }

  return (
    <Page
      width="form"
      overlap
      header={<CourtHeader width="form" overlap back={{ to: ROUTES.teams, label: 'Mis equipos' }} title="Crear equipo" />}
    >
      <div className={`w-full max-w-[480px] p-5 sm:p-6 ${CARD_CLASS}`}>
        {prefill === null ? (
          <Spinner label="Cargando formulario" />
        ) : (
          <TeamForm
            initialValues={{
              name: '',
              sport: 'futbol',
              logoUrl: '',
              comunaIds: prefill.map((comuna) => comuna.id),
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
    </Page>
  )
}
