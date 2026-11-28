import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { LoadingSkeleton } from '../components/LoadingSkeleton'
import { teamDetailPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { roleOf } from '../features/equipos/panel'
import { Cancha3D } from '../features/formacion/Cancha3D'
import type { CameraMode } from '../features/formacion/escena'
import {
  BASES,
  FORMATS,
  FORMAT_LONG,
  FORMAT_SHORT,
  assign,
  bench,
  defaultPositions,
  initialBoard,
  isCustom,
  keyMove,
  moveSlot,
  resetPositions,
  sameBoard,
  titularesText,
  toInput,
  tokenViews,
  withBase,
  withFormat,
} from '../features/formacion/formacion'
import type { BoardState } from '../features/formacion/formacion'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { getTeamFormation, saveTeamFormation } from '../services/formation'
import type { FormationFormat } from '../services/formation'
import { getTeam } from '../services/teams'
import type { TeamDetail } from '../services/teams'
import { decodeJwtSubject } from '../utils/jwt'
import { errorMessage } from '../utils/errors'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/desafios/lanzar.css'
import '../features/formacion/formacion.css'

export const FORMATION_LOAD_ERROR = 'No pudimos cargar la pizarra. Intenta de nuevo en unos minutos.'
export const FORMATION_DENIED = 'No tienes acceso a este equipo.'
export const FORMATION_SAVE_ERROR = 'No pudimos guardar la formación. Tus cambios siguen aquí: intenta de nuevo.'
export const FORMATION_SAVED = 'Formación guardada.'
export const FORMATION_PLAYER_NOTE = 'Solo el capitán puede cambiar la formación.'

type ScreenState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; team: TeamDetail; saved: BoardState }

const TITLE_ID = 'pzf-title'

function friendlyLoadError(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) return FORMATION_DENIED
  return errorMessage(error, FORMATION_LOAD_ERROR)
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

/**
 * SCRUM-203 · Pizarra táctica (`/teams/:teamId/formacion`, artboards `FormacionGestion` y
 * `FormacionGestion-Movil`). Formato F5/F7/F11, 3 formaciones base por formato, cancha 3D con
 * arrastre, alineación por puesto con "Agregar" en los cupos libres, banca y "Guardar formación".
 * El jugador la ve en solo lectura.
 */
export function TeamFormation() {
  const { teamId } = useParams<{ teamId: string }>()
  const { accessToken, user } = useAuth()
  if (accessToken === null || teamId === undefined) return null
  const myUserId = user?.id ?? decodeJwtSubject(accessToken)
  return <FormationScreen accessToken={accessToken} teamId={teamId} myUserId={myUserId} />
}

function FormationScreen({ accessToken, teamId, myUserId }: { accessToken: string; teamId: string; myUserId: string | null }) {
  const logoutOn401 = useLogoutOn401()
  const [state, setState] = useState<ScreenState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [board, setBoard] = useState<BoardState | null>(null)
  const [layoutKey, setLayoutKey] = useState(0)
  const [camera, setCamera] = useState<CameraMode>('3d')
  const [selected, setSelected] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [announce, setAnnounce] = useState('')
  const titleRef = useRef<HTMLHeadingElement>(null)
  const saveRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([getTeam(accessToken, teamId, controller.signal), getTeamFormation(accessToken, teamId, controller.signal)])
      .then(([team, formation]) => {
        if (controller.signal.aborted) return
        const initial = initialBoard(formation, team.members, team.format)
        setBoard(initial)
        setState({ status: 'ready', team, saved: initial })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbort(error) || logoutOn401(error)) return
        setState({ status: 'error', message: friendlyLoadError(error) })
      })
    return () => controller.abort()
  }, [accessToken, teamId, logoutOn401, reloadKey])

  const ready = state.status === 'ready' ? state : null
  const members = useMemo(() => ready?.team.members ?? [], [ready])
  const tokens = useMemo(() => (board ? tokenViews(board, members) : []), [board, members])

  function handleReload(): void {
    titleRef.current?.focus()
    setState({ status: 'loading' })
    setReloadKey((key) => key + 1)
  }

  if (state.status !== 'ready' || board === null) {
    return (
      <main className="pz-app pzc" aria-labelledby={TITLE_ID}>
        <div className="pzf-col">
          <h1 id={TITLE_ID} ref={titleRef} tabIndex={-1} className="pzf-title">
            Táctica y formación
          </h1>
          {state.status === 'loading' ? <LoadingSkeleton label="Cargando la pizarra" layout="detail" /> : null}
          {state.status === 'error' ? (
            <div role="alert" className="pzl-alert">
              <p className="pzl-alert__text">{state.message}</p>
              {state.message !== FORMATION_DENIED ? (
                <button type="button" className="pzl-alert__action" onClick={handleReload}>
                  Reintentar
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </main>
    )
  }

  const team = state.team
  const isCaptain = roleOf(team.members, myUserId) === 'capitan'
  const editable = isCaptain && !team.archived
  const current = board
  const custom = isCustom(current)
  const dirty = !sameBoard(state.saved, current)
  const benchMembers = bench(current, members)
  const formName = current.base

  function change(next: BoardState, relayout: boolean): void {
    setBoard(next)
    setNotice('')
    if (relayout) {
      setSelected(null)
      setLayoutKey((key) => key + 1)
    }
  }

  function pickFormat(format: FormationFormat): void {
    if (format !== current.format) change(withFormat(current, format), true)
  }

  function pickBase(base: string): void {
    if (base !== current.base) change(withBase(current, current.format, base), true)
  }

  function handleReset(): void {
    change(resetPositions(current), true)
    setAnnounce('Posiciones restablecidas.')
  }

  function handleMove(index: number, x: number, y: number): void {
    change(moveSlot(current, index, x, y), false)
    const token = tokens[index]
    if (token) setAnnounce(`${token.name}, movido.`)
  }

  function handlePick(index: number): void {
    const next = selected === index ? null : index
    setSelected(next)
    const token = tokens[index]
    if (token) {
      setAnnounce(next === null ? `${token.name}, suelto.` : `${token.name}, elegido. Toca la cancha o usa las flechas para moverlo.`)
    }
  }

  function handlePlace(x: number, y: number): void {
    if (selected === null) return
    handleMove(selected, x, y)
  }

  function handleArrow(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    const move = keyMove(event.key)
    if (move === null) return
    event.preventDefault()
    if (selected !== index) setSelected(index)
    const slot = current.slots[index]
    if (!slot) return
    change(moveSlot(current, index, slot.x + move.dx, slot.y + move.dy), false)
    const token = tokens[index]
    if (token) setAnnounce(`${token.name}, ${move.text}.`)
  }

  function handleAssign(index: number, userId: string | null): void {
    change(assign(current, index, userId), false)
    const member = members.find((m) => m.userId === userId)
    const token = tokens[index]
    if (token) setAnnounce(member ? `${member.user.name} a ${token.name.split(':')[0]}.` : `${token.name.split(':')[0]} queda libre.`)
  }

  function handleSave(): void {
    if (saving || !editable) return
    const submitted = current
    setSaving(true)
    setSaveError(null)
    setNotice('')
    saveTeamFormation(accessToken, teamId, toInput(submitted))
      .then((saved) => {
        const confirmed = initialBoard(saved, members, team.format)
        setState({ status: 'ready', team, saved: confirmed })
        setBoard((now) => (now !== null && sameBoard(now, submitted) ? confirmed : now))
        setNotice(FORMATION_SAVED)
      })
      .catch((error: unknown) => {
        if (!logoutOn401(error)) setSaveError(errorMessage(error, FORMATION_SAVE_ERROR))
      })
      .finally(() => setSaving(false))
  }

  const detailPath = teamDetailPath(teamId)
  const canvasLabel = `Cancha en 3D, ${FORMAT_LONG[current.format]} ${formName}: ${tokens.map((t) => t.name).join('; ')}.${
    editable ? ' Arrastra las fichas para moverlas, o elige una en la alineación y usa las flechas.' : ''
  }`

  return (
    <main className="pz-app pzc" aria-labelledby={TITLE_ID}>
      <div className="pzf-col">
        <header className="pzf-head">
          <Link to={detailPath} className="pzf-back" aria-label={`Volver a ${team.name}`}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </Link>
          <div className="pzf-head__text">
            <p className="pzc-eyebrow">Táctica y formación</p>
            <p className="pzf-head__sub">
              {team.name} · {FORMAT_LONG[current.format]}
            </p>
          </div>
        </header>

        <div className="pzf-hero">
          <h1 id={TITLE_ID} ref={titleRef} tabIndex={-1} className="pzf-title">
            {team.name} · <span className="pzf-title__hl">{formName}</span>
          </h1>
          <p className="pzf-meta">
            <span>{FORMAT_LONG[current.format]}</span>
            <span aria-hidden="true"> · </span>
            <span>{titularesText(current)}</span>
            {custom ? <span className="pzf-chip">Posiciones personalizadas</span> : null}
          </p>
          {!editable ? <p className="pzf-note">{team.archived ? 'El equipo está archivado: la formación es de solo lectura.' : FORMATION_PLAYER_NOTE}</p> : null}
        </div>

        <div className="pzf-grid">
          <section aria-labelledby="pzf-pizarra" className="pzf-card pzf-board">
            <div className="pzf-row">
              <h2 id="pzf-pizarra" className="pzf-h2">
                La pizarra
              </h2>
              <div className="pzf-tools">
                {editable ? (
                  <div role="group" aria-label="Formato" className="pzf-seg">
                    {FORMATS.map((format) => (
                      <button key={format} type="button" className="pzf-seg__btn" aria-pressed={format === current.format} onClick={() => pickFormat(format)}>
                        <span aria-hidden="true">{FORMAT_SHORT[format]}</span>
                        <span className="pzc-sr">{FORMAT_LONG[format]}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
                <div role="group" aria-label="Vista de la cancha" className="pzf-seg">
                  <button type="button" className="pzf-seg__btn" aria-pressed={camera === '3d'} onClick={() => setCamera('3d')}>
                    Vista 3D
                  </button>
                  <button type="button" className="pzf-seg__btn" aria-pressed={camera === 'arriba'} onClick={() => setCamera('arriba')}>
                    Desde arriba
                  </button>
                </div>
                {editable ? (
                  <button type="button" className="pzf-btn" onClick={handleReset}>
                    Restablecer
                  </button>
                ) : null}
              </div>
            </div>
            <Cancha3D
              tokens={tokens}
              layoutKey={layoutKey}
              camera={camera}
              selected={editable ? selected : null}
              interactive={editable}
              label={canvasLabel}
              onMove={handleMove}
              onPick={handlePick}
              onPlace={handlePlace}
            />
            {editable ? (
              <p className="pzf-help">
                Arrastra una ficha con el cursor o con el dedo. También puedes tocarla y después tocar la cancha, o elegirla en la
                alineación y moverla con las flechas. Las fichas claras son cupos libres.
              </p>
            ) : null}
          </section>

          <div className="pzf-side">
            {editable ? (
              <section aria-labelledby="pzf-formaciones" className="pzf-card">
                <h2 id="pzf-formaciones" className="pzf-label">
                  Formaciones · {FORMAT_LONG[current.format]}
                </h2>
                <div className="pzf-forms">
                  {BASES[current.format].map((info) => {
                    const on = info.base === current.base
                    return (
                      <button key={info.base} type="button" className="pzf-form" aria-pressed={on} onClick={() => pickBase(info.base)}>
                        <span aria-hidden="true" className="pzf-mini">
                          {defaultPositions(info.base).map((p, i) => (
                            <span key={i} className="pzf-mini__dot" style={{ left: `${p.x}%`, top: `${p.y}%` }} />
                          ))}
                        </span>
                        <span className="pzf-form__text">
                          <span className="pzf-form__name">{info.base}</span>
                          <span className="pzf-form__desc">{info.desc}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </section>
            ) : null}

            <section aria-labelledby="pzf-alineacion" className="pzf-card">
              <div className="pzf-row">
                <h2 id="pzf-alineacion" className="pzf-label">
                  Alineación
                </h2>
                <span className="pzf-muted">{titularesText(current)}</span>
              </div>
              <ul className="pzf-lineup">
                {tokens.map((token, index) => {
                  const slot = current.slots[index]
                  const posName = token.name.split(':')[0]
                  return (
                    <li key={index} className="pzf-lineup__row">
                      <span className="pzf-pos" aria-hidden="true">
                        {token.pos}
                      </span>
                      <span className="pzc-sr">{posName}:</span>
                      {token.filled ? (
                        <span className="pzf-lineup__name">
                          {members.find((m) => m.userId === slot?.userId)?.user.name}
                          {token.captain ? <span className="pzf-cap">Capitán</span> : null}
                        </span>
                      ) : (
                        <span className="pzf-lineup__free">Cupo libre</span>
                      )}
                      {editable ? (
                        <span className="pzf-lineup__actions">
                          <button
                            type="button"
                            className="pzf-btn pzf-btn--sm"
                            aria-pressed={selected === index}
                            aria-label={`Mover ficha de ${posName}`}
                            aria-describedby="pzf-keys"
                            onClick={() => handlePick(index)}
                            onKeyDown={(event) => handleArrow(event, index)}
                          >
                            Mover
                          </button>
                          {token.filled ? (
                            <button type="button" className="pzf-btn pzf-btn--sm" onClick={() => handleAssign(index, null)} aria-label={`Pasar a la banca a quien juega de ${posName}`}>
                              A la banca
                            </button>
                          ) : benchMembers.length > 0 ? (
                            <select
                              className="pzf-select"
                              aria-label={`Agregar jugador de ${posName}`}
                              value=""
                              onChange={(event) => handleAssign(index, event.target.value || null)}
                            >
                              <option value="">Agregar</option>
                              {benchMembers.map((member) => (
                                <option key={member.userId} value={member.userId}>
                                  {member.user.name}
                                </option>
                              ))}
                            </select>
                          ) : null}
                        </span>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
              {editable ? (
                <p id="pzf-keys" className="pzf-muted">
                  Con “Mover” elegido, las flechas llevan la ficha: derecha hacia el arco rival, izquierda hacia el propio, arriba y abajo hacia las bandas.
                </p>
              ) : null}
            </section>

            <section aria-labelledby="pzf-banca" className="pzf-card">
              <div className="pzf-row">
                <h2 id="pzf-banca" className="pzf-label">
                  Banca
                </h2>
                <span className="pzf-muted">{benchMembers.length === 1 ? '1 suplente' : `${benchMembers.length} suplentes`}</span>
              </div>
              {benchMembers.length === 0 ? (
                <p className="pzf-muted">Sin suplentes. Los jugadores que no entren en la cancha quedan aquí.</p>
              ) : (
                <ul className="pzf-bench">
                  {benchMembers.map((member) => (
                    <li key={member.userId}>
                      {member.user.name}
                      {member.role === 'capitan' ? <span className="pzf-cap">Capitán</span> : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>

        <div className="pzf-foot">
          {saveError ? (
            <div role="alert" className="pzl-alert">
              <p className="pzl-alert__text">{saveError}</p>
              <button
                type="button"
                className="pzl-alert__action"
                onClick={() => {
                  saveRef.current?.focus()
                  handleSave()
                }}
              >
                Reintentar
              </button>
            </div>
          ) : null}
          <p role="status" className="pzf-status">
            {notice || (dirty && editable ? 'Tienes cambios sin guardar.' : '')}
          </p>
          <div className="pzf-actions">
            {editable ? (
              <button ref={saveRef} type="button" className="pzc-cta pzf-save" aria-disabled={saving ? true : undefined} onClick={handleSave}>
                {saving ? 'Guardando…' : 'Guardar formación'}
              </button>
            ) : null}
            <Link to={detailPath} className="pzc-secondary pzf-cancel">
              {editable ? 'Cancelar' : 'Volver al equipo'}
            </Link>
          </div>
        </div>

        <div className="pzc-sr" aria-live="polite">
          {announce}
        </div>
      </div>
    </main>
  )
}
