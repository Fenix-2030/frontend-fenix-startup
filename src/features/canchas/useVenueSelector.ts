import { useCallback, useEffect, useRef, useState } from 'react'
import type { SportToken } from '../../constants/sports'
import { useAuth } from '../../context/auth-context'
import { useLogoutOn401 } from '../../hooks/useLogoutOn401'
import { ApiError } from '../../services/api'
import { getCachedComunas, getComunas } from '../../services/comunas'
import type { Comuna } from '../../services/comunas'
import { listTeams } from '../../services/teams'
import type { TeamSummary } from '../../services/teams'
import { listVenues } from '../../services/venues'
import type { VenueSummary } from '../../services/venues'
import { errorMessage } from '../../utils/errors'
import { FILTER_OUT_MS, PAGE_SIZE } from './coverflow'
import { getSelectorMemory, rememberSelector } from './selectorMemory'
import type { Phase } from './coverflow'

/** `team` = "Tus comunas primero" (o todas, si el equipo no tiene comunas). */
export type ComunaFilter = 'team' | string

export type SelectorStatus = 'loading' | 'ready' | 'error'

/** Mínimo de la fase de salida al cambiar filtro (SPEC §4.2): lo mismo que dura su transición. */
export const OUT_MS = FILTER_OUT_MS
/** Duración de la fase de entrada. */
export const ENTER_MS = 260

const raf2 = (fn: () => void) => {
  if (typeof requestAnimationFrame !== 'function') {
    fn()
    return
  }
  requestAnimationFrame(() => requestAnimationFrame(fn))
}

/** Equipo cuyas comunas ordenan el listado: el que capitaneo del deporte; si no, cualquiera que capitaneo. */
export function teamFor(teams: readonly TeamSummary[], sport: SportToken): TeamSummary | null {
  const captain = teams.filter((t) => t.myRole === 'capitan')
  return captain.find((t) => t.sport === sport) ?? captain[0] ?? null
}

interface ListResult {
  key: string
  venues: VenueSummary[]
  total: number
  /** Sube cada vez que se aplica un listado nuevo (el selector vuelve al índice 0). */
  seq: number
}

/**
 * SCRUM-76 · Datos del selector "Encuentra cancha": equipos del capitán, catálogo de comunas
 * y `GET /api/venues` paginado de a 12 (`forTeamId` + `comunaId`). En 3D, al cambiar el
 * filtro hay una fase de salida (≥ 190 ms, el listado anterior se aleja) → se aplica el nuevo
 * en `pre` → entrada (260 ms). En 2D se muestra el estado de carga.
 *
 * El estado se deriva de una clave de consulta: el efecto solo pide datos y aplica resultados
 * en callbacks (sin setState síncrono dentro del efecto).
 */
export function useVenueSelector({ animated, restore = false }: { animated: boolean; restore?: boolean }) {
  const { user, accessToken } = useAuth()
  const owner = user?.id ?? null
  // Memoria del usuario actual (vacía si es de otro). El listado solo se reutiliza al volver.
  const [saved] = useState(() => getSelectorMemory(owner))
  const savedList = restore ? saved.list : null
  const logoutOn401 = useLogoutOn401()

  const [teams, setTeams] = useState<TeamSummary[] | null>(() => saved.teams)
  const [comunas, setComunas] = useState<Comuna[]>(() => getCachedComunas() ?? [])
  // SCRUM-118: al volver del detalle se parte de los filtros y del listado recordados.
  const [sport, setSport] = useState<SportToken | null>(() => saved.sport)
  const [comuna, setComuna] = useState<ComunaFilter>(() => saved.comuna)
  const [retryKey, setRetryKey] = useState(0)

  const [result, setResult] = useState<ListResult | null>(() => savedList)
  const restoredRef = useRef<ListResult | null>(savedList)
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)
  const [moreError, setMoreError] = useState<{ key: string; message: string } | null>(null)
  const [phaseState, setPhaseState] = useState<Phase>('idle')
  const [loadingMore, setLoadingMore] = useState(false)
  const moreRef = useRef<AbortController | null>(null)
  const animatedRef = useRef(animated)
  const hasResultRef = useRef(false)
  useEffect(() => {
    animatedRef.current = animated
    hasResultRef.current = result !== null
  }, [animated, result])

  // Equipos (deporte inicial y `forTeamId`) y catálogo de comunas.
  useEffect(() => {
    if (accessToken === null) return undefined
    const controller = new AbortController()
    listTeams(accessToken, controller.signal)
      .then((list) => {
        // Si son los mismos equipos, se conserva la referencia (no cambia la consulta).
        setTeams((prev) => (prev && JSON.stringify(prev) === JSON.stringify(list) ? prev : list))
        rememberSelector(owner, { teams: list })
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || logoutOn401(err)) return
        setTeams([]) // Sin equipos legibles: el selector sigue funcionando sin afinidad.
      })
    getComunas()
      .then((list) => {
        if (!controller.signal.aborted) setComunas(list)
      })
      .catch(() => undefined) // El combobox queda solo con "Todas las comunas".
    return () => controller.abort()
  }, [accessToken, logoutOn401, owner])

  const captainTeam = teams?.find((t) => t.myRole === 'capitan')
  const effectiveSport: SportToken = sport ?? captainTeam?.sport ?? 'futbol'
  const team = teams ? teamFor(teams, effectiveSport) : null
  const teamId = team?.id
  const teamComunas = team?.comunas ?? []
  const comunaId = comuna === 'team' ? undefined : comuna
  const queryKey = teams === null ? null : `${effectiveSport}|${comunaId ?? ''}|${teamId ?? ''}|${retryKey}`

  useEffect(() => {
    if (accessToken === null || queryKey === null) return undefined
    // Listado recordado de esta misma consulta (volver del detalle): no se vuelve a pedir.
    if (restoredRef.current !== null) {
      const restoredKey = restoredRef.current.key
      restoredRef.current = null
      if (restoredKey === queryKey) return undefined
    }
    moreRef.current?.abort()
    const controller = new AbortController()
    const started = Date.now()
    const transition = animatedRef.current && hasResultRef.current
    listVenues({ sport: effectiveSport, forTeamId: teamId, comunaId, limit: PAGE_SIZE, offset: 0 }, accessToken, controller.signal)
      .then((data) => {
        const apply = () => {
          if (controller.signal.aborted) return
          setResult((current) => ({ key: queryKey, venues: data.venues, total: data.total, seq: (current?.seq ?? 0) + 1 }))
          if (!transition) {
            setPhaseState('idle')
            return
          }
          setPhaseState('pre')
          raf2(() => {
            if (controller.signal.aborted) return
            setPhaseState('enter')
            window.setTimeout(() => {
              if (!controller.signal.aborted) setPhaseState('idle')
            }, ENTER_MS)
          })
        }
        const wait = OUT_MS - (Date.now() - started)
        if (transition && wait > 0) window.setTimeout(apply, wait)
        else apply()
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || logoutOn401(err)) return
        // 400 de la query (p. ej. comuna que ya no existe): se restablecen los filtros.
        if (err instanceof ApiError && err.status === 400 && comunaId !== undefined) {
          setComuna('team')
          return
        }
        setPhaseState('idle')
        setFailure({ key: queryKey, message: errorMessage(err, 'No pudimos cargar las canchas.') })
      })
    return () => controller.abort()
    // queryKey resume deporte, comuna, equipo y reintento.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken, queryKey, logoutOn401])

  const current = result !== null && result.key === queryKey ? result : null
  const failed = failure !== null && failure.key === queryKey
  let status: SelectorStatus
  let phase: Phase = phaseState
  if (failed) status = 'error'
  else if (current) status = 'ready'
  else if (animated && result !== null && queryKey !== null) {
    // Transición de filtro: el listado anterior sigue montado mientras se aleja.
    status = 'ready'
    phase = 'out'
  } else status = 'loading'
  const shown = current ?? (status === 'ready' ? result : null)

  // Último listado aplicado, legible desde callbacks async sin cierres viejos.
  const listRef = useRef<ListResult | null>(null)
  useEffect(() => {
    listRef.current = current
    if (current) rememberSelector(owner, { list: current })
  }, [current, owner])
  useEffect(() => {
    rememberSelector(owner, { sport, comuna })
  }, [sport, comuna, owner])
  const inflightRef = useRef<Promise<number> | null>(null)

  /** Una página (o todas las que falten con `all`) del listado `key`. Devuelve cuántas quedan cargadas. */
  const fetchMore = useCallback(
    async (key: string, all: boolean): Promise<number> => {
      const start = listRef.current
      if (accessToken === null || start === null || start.key !== key) return start?.venues.length ?? 0
      // Nada que pedir si ya está todo cargado.
      if (start.venues.length >= start.total) return start.venues.length
      const controller = new AbortController()
      moreRef.current = controller
      setLoadingMore(true)
      setMoreError(null)
      let offset = start.venues.length
      try {
        let acc: VenueSummary[] = []
        let latestTotal = start.total
        do {
          const data = await listVenues(
            { sport: effectiveSport, forTeamId: teamId, comunaId, limit: all ? 50 : PAGE_SIZE, offset },
            accessToken,
            controller.signal,
          )
          if (controller.signal.aborted) return offset
          acc = [...acc, ...data.venues]
          offset += data.venues.length
          latestTotal = data.total
          if (data.venues.length === 0) break
        } while (all && offset < latestTotal)
        const base = listRef.current
        if (base && base.key === key) {
          // Respaldo: nunca se agrega dos veces la misma cancha.
          const seen = new Set(base.venues.map((v) => v.id))
          const fresh = acc.filter((v) => !seen.has(v.id))
          const next = { ...base, venues: [...base.venues, ...fresh], total: latestTotal }
          listRef.current = next
          setResult((r) => (r && r.key === key ? next : r))
          return next.venues.length
        }
        return offset
      } catch (err) {
        // Un fallo de una página siguiente NO tira el listado: se conserva lo cargado y se
        // reintenta al seguir navegando (3D) o con "Ver más" (2D).
        if (!controller.signal.aborted && !logoutOn401(err)) {
          setMoreError({ key, message: errorMessage(err, 'No pudimos cargar más canchas.') })
        }
        return start.venues.length
      } finally {
        if (moreRef.current === controller) moreRef.current = null
        setLoadingMore(false)
      }
    },
    [accessToken, effectiveSport, teamId, comunaId, logoutOn401],
  )

  /**
   * Pide la página siguiente (o todas con `all`). Si ya hay una en vuelo, la espera; con `all`
   * sigue pidiendo después hasta completar ("Fin", SPEC §4.3).
   */
  const loadMore = useCallback(
    async (all = false): Promise<number> => {
      const key = listRef.current?.key
      if (key === undefined) return 0
      // Cargas en serie: se espera cualquier carga en vuelo (también la que otro llamador lanzó
      // mientras esperábamos) y se revalida antes de pedir, así dos "Fin" seguidos no duplican.
      while (inflightRef.current) {
        const loaded = await inflightRef.current
        if (!all) return loaded
      }
      const now = listRef.current
      if (!now || now.key !== key || now.venues.length >= now.total) return now?.venues.length ?? 0
      const p = fetchMore(key, all)
      inflightRef.current = p
      try {
        return await p
      } finally {
        if (inflightRef.current === p) inflightRef.current = null
      }
    },
    [fetchMore],
  )

  useEffect(() => () => moreRef.current?.abort(), [])

  return {
    teams,
    team,
    teamComunas,
    comunas,
    sport: effectiveSport,
    setSport: (s: SportToken) => setSport(s),
    comuna,
    setComuna: (c: ComunaFilter) => setComuna(c),
    status,
    error: failed ? failure.message : null,
    /** Error de una página siguiente (el listado cargado se conserva). */
    moreError: moreError !== null && moreError.key === queryKey ? moreError.message : null,
    venues: shown?.venues ?? [],
    total: shown?.total ?? 0,
    phase,
    listKey: shown?.seq ?? 0,
    loadingMore,
    loadMore,
    retry: () => setRetryKey((k) => k + 1),
  }
}
