import { describe, expect, it } from 'vitest'
import {
  normalizeEmail,
  toFieldErrors,
  validateEmail,
  validateLogoUrl,
  validateName,
  validatePassword,
  validateTeamName,
} from './validation'

describe('validateEmail', () => {
  it('rechaza email vacío', () => {
    expect(validateEmail('')).toBe('Ingresa tu email')
    expect(validateEmail('   ')).toBe('Ingresa tu email')
  })

  it('rechaza formato inválido', () => {
    expect(validateEmail('sin-arroba')).toBe('El email es inválido')
    expect(validateEmail('a@b')).toBe('El email es inválido')
  })

  it('rechaza emails de más de 254 caracteres', () => {
    const long = `${'a'.repeat(245)}@example.com`
    expect(validateEmail(long)).toBe('El email es inválido')
  })

  it('acepta un email válido (con espacios y mayúsculas) y lo normaliza', () => {
    expect(validateEmail('  Ana@Example.COM ')).toBeNull()
    expect(normalizeEmail('  Ana@Example.COM ')).toBe('ana@example.com')
  })
})

describe('validatePassword', () => {
  it('rechaza contraseña vacía', () => {
    expect(validatePassword('')).toBe('Ingresa tu contraseña')
  })

  it('rechaza menos de 8 caracteres', () => {
    expect(validatePassword('1234567')).toBe('La contraseña debe tener entre 8 y 72 caracteres')
  })

  it('rechaza más de 72 caracteres', () => {
    expect(validatePassword('a'.repeat(73))).toBe('La contraseña debe tener entre 8 y 72 caracteres')
  })

  it('acepta contraseñas de 8 a 72 caracteres', () => {
    expect(validatePassword('password123')).toBeNull()
    expect(validatePassword('a'.repeat(72))).toBeNull()
  })
})

describe('validateName', () => {
  it('rechaza nombre vacío o solo espacios', () => {
    expect(validateName('')).toBe('Ingresa tu nombre')
    expect(validateName('   ')).toBe('Ingresa tu nombre')
  })

  it('rechaza nombres de menos de 2 caracteres', () => {
    expect(validateName('A')).toBe('El nombre debe tener entre 2 y 100 caracteres')
  })

  it('rechaza nombres de más de 100 caracteres', () => {
    expect(validateName('a'.repeat(101))).toBe('El nombre debe tener entre 2 y 100 caracteres')
  })

  it('acepta un nombre válido (con espacios alrededor)', () => {
    expect(validateName('  Ana Pérez  ')).toBeNull()
  })
})

describe('toFieldErrors', () => {
  it('mapea solo los campos permitidos y conserva el primer mensaje por campo', () => {
    const result = toFieldErrors(
      [
        { field: 'email', message: 'primero' },
        { field: 'email', message: 'segundo' },
        { field: 'otro', message: 'no permitido' },
      ],
      ['email'],
    )
    expect(result).toEqual({ email: 'primero' })
  })

  it('devuelve objeto vacío sin errores', () => {
    expect(toFieldErrors([], ['email'])).toEqual({})
  })
})

describe('validateTeamName', () => {
  it('rechaza nombre vacío o solo espacios', () => {
    expect(validateTeamName('')).toBe('Ingresa el nombre del equipo')
    expect(validateTeamName('   ')).toBe('Ingresa el nombre del equipo')
  })

  it('rechaza más de 60 caracteres', () => {
    expect(validateTeamName('a'.repeat(61))).toBe('El nombre debe tener entre 1 y 60 caracteres')
  })

  it('acepta 1 a 60 caracteres (con espacios alrededor)', () => {
    expect(validateTeamName('A')).toBeNull()
    expect(validateTeamName('a'.repeat(60))).toBeNull()
    expect(validateTeamName('  Los Pumas  ')).toBeNull()
  })
})

describe('validateLogoUrl', () => {
  it('acepta vacío (logo opcional)', () => {
    expect(validateLogoUrl('')).toBeNull()
    expect(validateLogoUrl('   ')).toBeNull()
  })

  it('rechaza URLs que no son http(s)', () => {
    expect(validateLogoUrl('ftp://cdn.example/logo.png')).toBe('La URL del logo debe ser http:// o https://')
    expect(validateLogoUrl('no-es-url')).toBe('La URL del logo debe ser http:// o https://')
  })

  it('rechaza más de 2048 caracteres', () => {
    const long = `https://cdn.example/${'a'.repeat(2048)}`
    expect(validateLogoUrl(long)).toBe('La URL del logo debe tener hasta 2048 caracteres')
  })

  it('acepta http y https válidos', () => {
    expect(validateLogoUrl('https://cdn.example/logo.png')).toBeNull()
    expect(validateLogoUrl('http://cdn.example/logo.png')).toBeNull()
  })
})
