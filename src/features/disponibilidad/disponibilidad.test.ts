import { describe, expect, it } from 'vitest'
import type { AvailabilityCell } from '../../services/availability'
import {
  DAYS,
  SLOTS,
  SLOTS_LEGEND,
  TOTAL_CELLS,
  arrowTarget,
  cellKey,
  cellLabel,
  sameSelection,
  savedText,
  summaryText,
  toCells,
  toSelection,
  toggleCell,
} from './disponibilidad'

describe('disponibilidad · grilla (SCRUM-225)', () => {
  it('7 días de lunes (1) a domingo (7) y 3 franjas con los tokens del contrato', () => {
    expect(DAYS.map((day) => day.day)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(DAYS.map((day) => day.short)).toEqual(['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'])
    expect(SLOTS.map((slot) => slot.slot)).toEqual(['manana', 'tarde', 'noche'])
    expect(TOTAL_CELLS).toBe(21)
  })

  it('AC3: las franjas son 8–13, 13–19 y 19–23 (manda el SPEC, no el 9–13 del artboard)', () => {
    expect(SLOTS.map((slot) => slot.hours)).toEqual(['8–13', '13–19', '19–23'])
    expect(SLOTS_LEGEND).toBe('Mañana 8–13 · Tarde 13–19 · Noche 19–23')
  })

  it('AC2: el nombre accesible de una casilla es "Día, franja"', () => {
    expect(cellLabel(DAYS[1], SLOTS[2])).toBe('Martes, noche')
    expect(cellLabel(DAYS[0], SLOTS[0])).toBe('Lunes, mañana')
    expect(cellLabel(DAYS[6], SLOTS[1])).toBe('Domingo, tarde')
  })

  it('los 21 nombres accesibles son distintos', () => {
    const labels = DAYS.flatMap((day) => SLOTS.map((slot) => cellLabel(day, slot)))
    expect(new Set(labels).size).toBe(21)
  })

  it('cellKey distingue día y franja', () => {
    expect(cellKey(2, 'noche')).toBe('2-noche')
    expect(cellKey(2, 'noche')).not.toBe(cellKey(2, 'tarde'))
    expect(cellKey(2, 'noche')).not.toBe(cellKey(3, 'noche'))
  })
})

describe('disponibilidad · selección', () => {
  const cells: AvailabilityCell[] = [
    { day: 6, slot: 'manana' },
    { day: 2, slot: 'noche' },
  ]

  it('toSelection funde los duplicados del servidor', () => {
    const selection = toSelection([...cells, { day: 2, slot: 'noche' }])
    expect(selection.size).toBe(2)
    expect(selection.has('2-noche')).toBe(true)
    expect(selection.has('6-manana')).toBe(true)
  })

  it('toggleCell marca y desmarca sin mutar la selección original', () => {
    const empty = toSelection([])
    const marked = toggleCell(empty, 2, 'noche')
    expect(empty.size).toBe(0)
    expect([...marked]).toEqual(['2-noche'])

    const unmarked = toggleCell(marked, 2, 'noche')
    expect(marked.size).toBe(1)
    expect(unmarked.size).toBe(0)
  })

  it('toCells ordena lunes → domingo y mañana → noche, sin importar el orden en que se marcó', () => {
    let selection = toSelection([])
    selection = toggleCell(selection, 7, 'manana')
    selection = toggleCell(selection, 2, 'noche')
    selection = toggleCell(selection, 2, 'manana')
    selection = toggleCell(selection, 1, 'tarde')

    expect(toCells(selection)).toEqual([
      { day: 1, slot: 'tarde' },
      { day: 2, slot: 'manana' },
      { day: 2, slot: 'noche' },
      { day: 7, slot: 'manana' },
    ])
  })

  it('toCells nunca repite ni pasa de 21, y descarta claves que no son de la grilla', () => {
    const everything = new Set(DAYS.flatMap((day) => SLOTS.map((slot) => cellKey(day.day, slot.slot))))
    everything.add('8-noche')
    everything.add('1-madrugada')

    const all = toCells(everything)
    expect(all).toHaveLength(21)
    expect(new Set(all.map((cell) => cellKey(cell.day, cell.slot))).size).toBe(21)
  })

  it('toCells de una selección vacía es [] ("no puedo ningún día")', () => {
    expect(toCells(toSelection([]))).toEqual([])
  })

  it('ida y vuelta: toCells(toSelection(x)) devuelve x ordenado', () => {
    expect(toCells(toSelection(cells))).toEqual([
      { day: 2, slot: 'noche' },
      { day: 6, slot: 'manana' },
    ])
  })

  it('sameSelection compara contenido, no orden ni identidad', () => {
    expect(sameSelection(toSelection(cells), toSelection([...cells].reverse()))).toBe(true)
    expect(sameSelection(toSelection(cells), toSelection([cells[0]]))).toBe(false)
    expect(sameSelection(toSelection([cells[0]]), toSelection([cells[1]]))).toBe(false)
    expect(sameSelection(toSelection([]), toSelection([]))).toBe(true)
  })
})

describe('disponibilidad · textos', () => {
  it('summaryText: sin casillas avisa qué pasa al guardar así', () => {
    expect(summaryText(0)).toBe('Sin casillas marcadas. Si guardas así, tus equipos verán que no puedes ningún día.')
  })

  it('summaryText: singular y plural sobre el total de 21', () => {
    expect(summaryText(1)).toBe('Marcaste 1 casilla de 21.')
    expect(summaryText(5)).toBe('Marcaste 5 casillas de 21.')
    expect(summaryText(21)).toBe('Marcaste 21 casillas de 21.')
  })

  it('savedText: confirma el guardado y distingue el guardado vacío', () => {
    expect(savedText(3)).toBe('Guardamos tu disponibilidad.')
    expect(savedText(0)).toBe('Guardamos tu disponibilidad: sin días marcados.')
  })
})

describe('disponibilidad · flechas del teclado', () => {
  it('cada flecha mueve una casilla en su dirección', () => {
    const middle = { row: 3, col: 1 }
    expect(arrowTarget(middle, 'ArrowUp')).toEqual({ row: 2, col: 1 })
    expect(arrowTarget(middle, 'ArrowDown')).toEqual({ row: 4, col: 1 })
    expect(arrowTarget(middle, 'ArrowLeft')).toEqual({ row: 3, col: 0 })
    expect(arrowTarget(middle, 'ArrowRight')).toEqual({ row: 3, col: 2 })
  })

  it('en los bordes no da la vuelta', () => {
    expect(arrowTarget({ row: 0, col: 0 }, 'ArrowUp')).toBeNull()
    expect(arrowTarget({ row: 0, col: 0 }, 'ArrowLeft')).toBeNull()
    expect(arrowTarget({ row: 6, col: 2 }, 'ArrowDown')).toBeNull()
    expect(arrowTarget({ row: 6, col: 2 }, 'ArrowRight')).toBeNull()
  })

  it('otras teclas no mueven el foco (Tab, Enter y espacio siguen siendo del navegador)', () => {
    for (const key of ['Tab', 'Enter', ' ', 'a', 'Home', 'constructor', 'toString']) {
      expect(arrowTarget({ row: 3, col: 1 }, key)).toBeNull()
    }
  })
})
