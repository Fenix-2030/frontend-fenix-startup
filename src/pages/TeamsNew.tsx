import { useNavigate } from 'react-router-dom'
import { TeamForm } from '../components/TeamForm'
import type { TeamFormValues } from '../components/TeamForm'
import { teamDetailPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { createTeam } from '../services/teams'

/** Pantalla 2: "Crear equipo" — nombre · deporte · logo opcional. */
export function TeamsNew() {
  const { accessToken } = useAuth()
  const navigate = useNavigate()

  async function handleSubmit(values: TeamFormValues) {
    if (accessToken === null) {
      return
    }
    const team = await createTeam(accessToken, values)
    navigate(teamDetailPath(team.id), { replace: true })
  }

  return (
    <main className="flex min-h-screen items-start justify-center bg-gray-50 p-4">
      <div className="w-full max-w-[480px] rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
        <h1 className="mb-6 text-2xl font-bold text-gray-900">Crear equipo</h1>
        <TeamForm
          initialValues={{ name: '', sport: 'futbol', logoUrl: '' }}
          onSubmit={handleSubmit}
          submitLabel="Crear equipo"
          submittingLabel="Creando…"
          fallbackError="No pudimos crear el equipo. Reintentá en unos minutos."
        />
      </div>
    </main>
  )
}
