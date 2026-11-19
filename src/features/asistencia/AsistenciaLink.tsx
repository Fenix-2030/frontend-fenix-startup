import { Link } from 'react-router-dom'
import { matchAttendancePath } from '../../constants/routes'
import './asistencia.css'

/**
 * SCRUM-229 (AC6) · Acceso secundario a "¿Quiénes llegaron?" desde el cierre y el detalle de un
 * partido terminado. Es un enlace (no compite con el botón principal de esas pantallas); la propia
 * pantalla de asistencia resuelve 404, 409 y errores sin afectar a quien la enlaza.
 */
export function AsistenciaLink({ matchId }: { matchId: string }) {
  return (
    <Link to={matchAttendancePath(matchId)} className="pzas-access">
      ¿Quiénes llegaron? Ver asistencia
    </Link>
  )
}
