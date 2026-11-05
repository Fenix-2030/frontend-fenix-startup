import { beforeEach, describe, expect, it } from 'vitest'
import { forgetSelectorList, getSelectorMemory, rememberSelector, resetSelectorMemory } from './selectorMemory'

const LIST = { key: 'futbol||t|0', venues: [], total: 0, seq: 1 }

describe('selectorMemory (SCRUM-118)', () => {
  beforeEach(() => resetSelectorMemory())

  it('es de un usuario: otro usuario (o nadie) la ve vacía', () => {
    rememberSelector('usr-a', { sport: 'basquetbol', list: LIST, venueId: 'v-1' })
    expect(getSelectorMemory('usr-a')).toMatchObject({ sport: 'basquetbol', list: LIST, venueId: 'v-1' })
    expect(getSelectorMemory('usr-b')).toMatchObject({ sport: null, list: null, teams: null, venueId: null })
    expect(getSelectorMemory(null).list).toBeNull()
    expect(getSelectorMemory(undefined).list).toBeNull()
  })

  it('al escribir otro usuario, descarta lo del anterior', () => {
    rememberSelector('usr-a', { sport: 'basquetbol', list: LIST })
    rememberSelector('usr-b', { comuna: 'macul' })
    expect(getSelectorMemory('usr-b')).toMatchObject({ sport: null, comuna: 'macul', list: null })
    expect(getSelectorMemory('usr-a').list).toBeNull()
  })

  it('sin usuario no guarda', () => {
    rememberSelector(null, { sport: 'otro' })
    rememberSelector(undefined, { sport: 'otro' })
    expect(getSelectorMemory('usr-a').sport).toBeNull()
  })

  it('forgetSelectorList borra el listado y la cancha, conserva filtros', () => {
    rememberSelector('usr-a', { sport: 'basquetbol', list: LIST, venueId: 'v-1' })
    forgetSelectorList()
    expect(getSelectorMemory('usr-a')).toMatchObject({ sport: 'basquetbol', list: null, venueId: null })
  })
})
