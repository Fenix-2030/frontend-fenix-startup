import { describe, expect, it } from 'vitest'
import {
  PREVIEW_MINUTES,
  PRICE_INVALID_ERROR,
  PRICE_MAX,
  PRICE_NOTE_MAX,
  PRICE_RANGE_ERROR,
  formatCLP,
  matchCost,
  parsePriceInput,
  pricePayload,
  pricePreview,
  samePrice,
  sharePerPlayer,
  toVenuePrice,
} from './precio'

describe('precio de la cancha (SCRUM-223) · formato de montos', () => {
  it.each([
    [0, '$0'],
    [1, '$1'],
    [999, '$999'],
    [1000, '$1.000'],
    [2679, '$2.679'],
    [25000, '$25.000'],
    [37500, '$37.500'],
    [1000000, '$1.000.000'],
    [1500000, '$1.500.000'],
  ])('formatCLP(%i) → %s (punto de miles, sin decimales)', (amount, text) => {
    expect(formatCLP(amount)).toBe(text)
  })

  it('redondea al peso y conserva el signo', () => {
    expect(formatCLP(2678.57)).toBe('$2.679')
    expect(formatCLP(-1500)).toBe('-$1.500')
  })
})

describe('precio de la cancha · cálculo de lo que ve el capitán', () => {
  it('el partido de ejemplo dura 90 minutos: precio por hora × 1,5', () => {
    expect(PREVIEW_MINUTES).toBe(90)
    expect(matchCost(25000)).toBe(37500)
    expect(matchCost(20000)).toBe(30000)
    expect(matchCost(1)).toBe(2) // 1,5 → hacia arriba
    expect(matchCost(25001)).toBe(37502) // 37.501,5 → hacia arriba
    expect(matchCost(PRICE_MAX)).toBe(1500000)
  })

  it('otras duraciones: 60 min es el precio por hora y 120 min el doble', () => {
    expect(matchCost(25000, 60)).toBe(25000)
    expect(matchCost(25000, 120)).toBe(50000)
  })

  it.each([
    ['f5', 10, 3750],
    ['f7', 14, 2679], // 37.500 ÷ 14 = 2.678,57
    ['f11', 22, 1705], // 37.500 ÷ 22 = 1.704,55
  ] as const)('con formato %s la cuota se reparte entre %i jugadores: $25.000 la hora → %i', (format, players, share) => {
    expect(pricePreview(25000, format)).toEqual({ total: 37500, players, perPlayer: share })
  })

  it('la cuota se redondea hacia arriba: entre todos siempre alcanza para el total', () => {
    expect(sharePerPlayer(15000, 14)).toBe(1072) // 1.071,43
    expect(sharePerPlayer(30000, 10)).toBe(3000) // exacta
    for (const perHour of [1, 999, 10000, 25000, 33333, PRICE_MAX]) {
      for (const format of ['f5', 'f7', 'f11'] as const) {
        const { total, players, perPlayer } = pricePreview(perHour, format)
        expect((perPlayer as number) * (players as number)).toBeGreaterThanOrEqual(total)
        expect(((perPlayer as number) - 1) * (players as number)).toBeLessThan(total)
      }
    }
  })

  it('sin formato solo hay total: ni jugadores ni cuota', () => {
    expect(pricePreview(25000, null)).toEqual({ total: 37500, players: null, perPlayer: null })
  })
})

describe('precio de la cancha · leer lo que escribe el dueño', () => {
  it.each(['', '   '])('vacío (%j) = quitar el precio', (raw) => {
    expect(parsePriceInput(raw)).toEqual({ kind: 'empty' })
  })

  it.each([
    ['25000', 25000],
    [' 25000 ', 25000],
    ['25.000', 25000],
    ['$25.000', 25000],
    ['$ 25 000', 25000],
    ['1', 1],
    ['1.000.000', 1000000],
    ['025000', 25000],
  ])('%j → %i', (raw, perHour) => {
    expect(parsePriceInput(raw)).toEqual({ kind: 'valid', perHour })
  })

  it.each(['abc', '25,5', '25.5', '25000,50', '-100', '25k', '2.50.00', '$', '1e5', '25.0000'])(
    '%j no es un precio (sin letras, decimales ni signos)',
    (raw) => {
      expect(parsePriceInput(raw)).toEqual({ kind: 'invalid', message: PRICE_INVALID_ERROR })
    },
  )

  it.each(['0', '1000001', '1.000.001', '99999999'])('%j está fuera del rango del contrato (1 a 1.000.000)', (raw) => {
    expect(parsePriceInput(raw)).toEqual({ kind: 'invalid', message: PRICE_RANGE_ERROR })
  })
})

describe('precio de la cancha · leer lo que llega del backend', () => {
  it.each([undefined, null, 'gratis', 25000, [], {}, { perHour: '25000' }, { perHour: 0 }, { perHour: -5 }, { perHour: 2.5 }])(
    'toVenuePrice(%j) → null (sin precio: no se muestra nada)',
    (value) => {
      expect(toVenuePrice(value)).toBeNull()
    },
  )

  it('conserva un precio completo', () => {
    expect(toVenuePrice({ perHour: 25000, format: 'f7', note: 'Incluye petos' })).toEqual({
      perHour: 25000,
      format: 'f7',
      note: 'Incluye petos',
    })
  })

  it('formato desconocido o ausente → null; nota vacía o que no es texto → null', () => {
    expect(toVenuePrice({ perHour: 25000 })).toEqual({ perHour: 25000, format: null, note: null })
    expect(toVenuePrice({ perHour: 25000, format: 'f9', note: '   ' })).toEqual({ perHour: 25000, format: null, note: null })
    expect(toVenuePrice({ perHour: 25000, format: null, note: 7 })).toEqual({ perHour: 25000, format: null, note: null })
  })
})

describe('precio de la cancha · cuerpo del PATCH', () => {
  it('sin precio → null (quitar), aunque haya formato o detalle', () => {
    expect(pricePayload(null, null, '')).toBeNull()
    expect(pricePayload(null, 'f7', 'Incluye petos')).toBeNull()
  })

  it('solo precio: `format` y `note` no viajan', () => {
    const payload = pricePayload(25000, null, '   ')
    expect(payload).toEqual({ perHour: 25000 })
    expect(Object.keys(payload ?? {})).toEqual(['perHour'])
  })

  it('con formato y detalle: el detalle viaja recortado', () => {
    expect(pricePayload(25000, 'f7', '  Incluye petos y balón ')).toEqual({
      perHour: 25000,
      format: 'f7',
      note: 'Incluye petos y balón',
    })
    expect(PRICE_NOTE_MAX).toBe(80)
  })

  it('samePrice: detecta que no hay nada que guardar', () => {
    const current = { perHour: 25000, format: 'f7' as const, note: 'Incluye petos' }
    expect(samePrice(null, null)).toBe(true)
    expect(samePrice(current, pricePayload(25000, 'f7', ' Incluye petos '))).toBe(true)
    expect(samePrice({ perHour: 25000, format: null, note: null }, { perHour: 25000 })).toBe(true)

    expect(samePrice(null, { perHour: 25000 })).toBe(false)
    expect(samePrice(current, null)).toBe(false)
    expect(samePrice(current, { perHour: 26000, format: 'f7', note: 'Incluye petos' })).toBe(false)
    expect(samePrice(current, { perHour: 25000, format: 'f5', note: 'Incluye petos' })).toBe(false)
    expect(samePrice(current, { perHour: 25000, note: 'Incluye petos' })).toBe(false)
    expect(samePrice(current, { perHour: 25000, format: 'f7' })).toBe(false)
    expect(samePrice(current, { perHour: 25000, format: 'f7', note: 'Otra' })).toBe(false)
  })
})
