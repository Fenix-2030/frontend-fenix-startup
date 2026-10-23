import { describe, expect, it } from 'vitest'
import type { SportToken } from '../constants/sports'
import {
  firstErrorStep,
  parseLatLng,
  validateLatLng,
  validatePhotoUrl,
  validateVenueAddress,
  validateVenueCity,
  validateVenueName,
  validateVenueSports,
} from './venueValidation'

describe('validateVenueName', () => {
  it('rechaza el nombre vacío', () => {
    expect(validateVenueName('   ')).toBe('Ingresa el nombre de la cancha')
  })

  it('rechaza nombres de más de 80 caracteres', () => {
    expect(validateVenueName('x'.repeat(81))).toContain('80')
  })

  it('acepta un nombre válido y lo mide con trim', () => {
    expect(validateVenueName('  Cancha Los Robles  ')).toBeNull()
  })
})

describe('validateVenueSports', () => {
  it('exige al menos un deporte', () => {
    expect(validateVenueSports([])).toBe('Elige al menos un deporte')
  })

  it('rechaza más de 3 deportes', () => {
    expect(validateVenueSports(['futbol', 'basquetbol', 'otro', 'futbol'] as SportToken[])).toContain('3')
  })

  it('acepta entre 1 y 3 deportes', () => {
    expect(validateVenueSports(['futbol'])).toBeNull()
    expect(validateVenueSports(['futbol', 'basquetbol', 'otro'])).toBeNull()
  })
})

describe('validateVenueCity', () => {
  it('rechaza ciudad vacía', () => {
    expect(validateVenueCity('')).toBe('Ingresa la ciudad')
  })

  it('rechaza ciudad de más de 100 caracteres', () => {
    expect(validateVenueCity('c'.repeat(101))).toContain('100')
  })

  it('acepta una ciudad válida', () => {
    expect(validateVenueCity('Córdoba')).toBeNull()
  })
})

describe('validateVenueAddress', () => {
  it('rechaza dirección vacía', () => {
    expect(validateVenueAddress('  ')).toBe('Ingresa la dirección')
  })

  it('rechaza dirección de menos de 5 caracteres', () => {
    expect(validateVenueAddress('Av 1')).toContain('5')
  })

  it('rechaza dirección de más de 200 caracteres', () => {
    expect(validateVenueAddress('a'.repeat(201))).toContain('200')
  })

  it('acepta una dirección válida', () => {
    expect(validateVenueAddress('Av. Siempre Viva 742')).toBeNull()
  })
})

describe('validateLatLng', () => {
  it('permite ambos vacíos', () => {
    expect(validateLatLng('', '')).toEqual({})
  })

  it('exige que lat y lng vayan juntos', () => {
    expect(validateLatLng('-31.4', '').lng).toBe('La latitud y la longitud van juntas')
    expect(validateLatLng('', '-64.18').lat).toBe('La latitud y la longitud van juntas')
  })

  it('valida rangos y formato numérico', () => {
    expect(validateLatLng('-91', '-64.18').lat).toContain('-90')
    expect(validateLatLng('-31.4', '181').lng).toContain('180')
    expect(validateLatLng('abc', '-64.18').lat).toBe('La latitud debe ser un número')
    expect(validateLatLng('-31.4', 'xyz').lng).toBe('La longitud debe ser un número')
    expect(validateLatLng('-31.4', '-64.18')).toEqual({})
  })
})

describe('parseLatLng', () => {
  it('devuelve objeto vacío si falta alguno', () => {
    expect(parseLatLng('', '')).toEqual({})
    expect(parseLatLng('-31.4', '')).toEqual({})
  })

  it('parsea ambos valores como números', () => {
    expect(parseLatLng('-31.4', '-64.18')).toEqual({ lat: -31.4, lng: -64.18 })
  })
})

describe('validatePhotoUrl', () => {
  it('rechaza URL vacía', () => {
    expect(validatePhotoUrl('  ')).toBe('Ingresa la URL de la foto')
  })

  it('rechaza texto sin protocolo o con protocolo inválido (AC-F2)', () => {
    expect(validatePhotoUrl('cdn.example.com/f1.jpg')).toContain('http:// o https://')
    expect(validatePhotoUrl('ftp://cdn.example.com/f1.jpg')).toContain('http:// o https://')
  })

  it('acepta URLs http y https', () => {
    expect(validatePhotoUrl('http://cdn.example.com/f1.jpg')).toBeNull()
    expect(validatePhotoUrl('https://cdn.example.com/f1.jpg')).toBeNull()
  })
})

describe('firstErrorStep', () => {
  it('mapea campos del BE al paso correcto', () => {
    expect(firstErrorStep([{ field: 'name', message: 'x' }])).toBe(0)
    expect(firstErrorStep([{ field: 'sports', message: 'x' }])).toBe(0)
    expect(firstErrorStep([{ field: 'city', message: 'x' }])).toBe(1)
    expect(firstErrorStep([{ field: 'latLng', message: 'x' }])).toBe(1)
    expect(firstErrorStep([{ field: 'photos', message: 'x' }])).toBe(2)
  })

  it('cae al paso final para campos desconocidos (p. ej. body)', () => {
    expect(firstErrorStep([{ field: 'body', message: 'x' }])).toBe(2)
  })
})
