import { describe, expect, it } from 'vitest'
import { captainMember, makeTeamDetail, playerMember } from '../../test/teams-fixtures'
import type { MemberView } from '../../services/teams'
import {
  BASES,
  assign,
  bench,
  defaultPositions,
  initialBoard,
  isCustom,
  keyMove,
  moveSlot,
  positionsOf,
  resetPositions,
  titularesText,
  tokenViews,
  withBase,
  withFormat,
} from './formacion'

const third: MemberView = {
  userId: 'usr-3',
  role: 'jugador',
  joinedAt: '2026-10-09T00:00:00.000Z',
  user: { id: 'usr-3', email: null as unknown as string, name: 'Carla Rojas' },
}

describe('pizarra táctica · lógica (SCRUM-203)', () => {
  it('3 bases por formato y cupos 5 / 7 / 11', () => {
    expect(BASES.f5.map((b) => b.base)).toEqual(['1-2-1', '2-2', '2-1-1'])
    expect(BASES.f7.map((b) => b.base)).toEqual(['2-3-1', '3-2-1', '3-1-2'])
    expect(BASES.f11.map((b) => b.base)).toEqual(['4-4-2', '4-3-3', '3-5-2'])
    for (const [format, n] of [['f5', 5], ['f7', 7], ['f11', 11]] as const) {
      for (const { base } of BASES[format]) {
        expect(positionsOf(base)).toHaveLength(n)
        expect(defaultPositions(base)).toHaveLength(n)
      }
    }
  })

  it('posiciones por defecto: arquero junto al arco propio y líneas hacia adelante', () => {
    expect(defaultPositions('2-3-1')).toEqual([
      { x: 6, y: 50 },
      { x: 22, y: 33.33 },
      { x: 22, y: 66.67 },
      { x: 48, y: 25 },
      { x: 48, y: 50 },
      { x: 48, y: 75 },
      { x: 74, y: 50 },
    ])
  })

  it('sin formación guardada: formato del equipo, primera base y capitán primero', () => {
    const board = initialBoard(null, [playerMember, captainMember], 'f5')
    expect(board.format).toBe('f5')
    expect(board.base).toBe('1-2-1')
    expect(board.slots.map((s) => s.userId)).toEqual([captainMember.userId, playerMember.userId, null, null, null])
    expect(initialBoard(null, [], null).format).toBe('f7')
  })

  it('con formación guardada la usa, y quien ya no es miembro queda libre', () => {
    const board = initialBoard(
      {
        format: 'f5',
        base: '2-2',
        updatedAt: '2026-11-20T21:00:00.000Z',
        slots: positionsOf('2-2').map((pos, index) => ({ index, pos, x: 10 + index, y: 50, userId: index === 0 ? 'usr-9' : index === 1 ? 'usr-2' : null })),
      },
      makeTeamDetail().members,
      'f7',
    )
    expect(board.base).toBe('2-2')
    expect(board.slots[0].userId).toBeNull()
    expect(board.slots[1].userId).toBe('usr-2')
  })

  it('cambiar de base o formato conserva el orden de jugadores y anima a posiciones por defecto', () => {
    const start = initialBoard(null, [captainMember, playerMember, third], 'f7')
    const moved = moveSlot(start, 1, 90, 10)
    expect(isCustom(moved)).toBe(true)
    const other = withBase(moved, 'f7', '3-2-1')
    expect(isCustom(other)).toBe(false)
    expect(other.slots.slice(0, 3).map((s) => s.userId)).toEqual(['usr-1', 'usr-2', 'usr-3'])
    const small = withFormat(other, 'f5')
    expect(small.base).toBe('1-2-1')
    expect(small.slots).toHaveLength(5)
    expect(isCustom(resetPositions(moved))).toBe(false)
  })

  it('mover respeta los límites de la cancha', () => {
    const board = moveSlot(initialBoard(null, [], 'f5'), 0, -20, 140)
    expect(board.slots[0]).toMatchObject({ x: 0, y: 100 })
  })

  it('flechas: derecha hacia el arco rival, arriba hacia la banda de arriba', () => {
    expect(keyMove('ArrowRight')).toMatchObject({ dx: 4, dy: 0 })
    expect(keyMove('ArrowUp')).toMatchObject({ dx: 0, dy: -4 })
    expect(keyMove('Enter')).toBeNull()
  })

  it('asignar: un jugador no queda en dos cupos y la banca es el resto', () => {
    const members = [captainMember, playerMember, third]
    const board = initialBoard(null, members.slice(0, 2), 'f5')
    expect(bench(board, members).map((m) => m.userId)).toEqual(['usr-3'])
    const swapped = assign(board, 3, 'usr-2')
    expect(swapped.slots[1].userId).toBeNull()
    expect(swapped.slots[3].userId).toBe('usr-2')
    const benched = assign(swapped, 0, null)
    expect(bench(benched, members).map((m) => m.userId)).toEqual(['usr-1', 'usr-3'])
    expect(titularesText(benched)).toBe('1 de 5 titulares')
  })

  it('fichas: iniciales y capitán para jugadores, puesto para cupos libres, nombres accesibles numerados', () => {
    const tokens = tokenViews(initialBoard(null, [captainMember, playerMember], 'f7'), [captainMember, playerMember])
    expect(tokens[0]).toMatchObject({ pos: 'ARQ', filled: true, captain: true, label: 'Ana · C', name: 'Arquero: Ana, capitán' })
    expect(tokens[1]).toMatchObject({ pos: 'DEF', filled: true, captain: false, label: 'Bob', name: 'Defensa 1: Bob' })
    expect(tokens[2]).toMatchObject({ pos: 'DEF', face: 'DEF', filled: false, label: 'Libre', name: 'Defensa 2: cupo libre' })
    expect(tokens[6]).toMatchObject({ pos: 'DEL', name: 'Delantero: cupo libre' })
  })
})
