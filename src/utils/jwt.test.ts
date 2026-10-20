import { describe, expect, it } from 'vitest'
import { decodeJwtSubject } from './jwt'

function b64url(value: string): string {
  return btoa(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

describe('decodeJwtSubject', () => {
  it('devuelve el claim sub de un access token (payload base64url)', () => {
    const payload = b64url(JSON.stringify({ sub: 'usr-1', email: 'ana@example.com', type: 'access' }))
    expect(decodeJwtSubject(`header.${payload}.signature`)).toBe('usr-1')
  })

  it('devuelve null cuando sub no es string', () => {
    const payload = b64url(JSON.stringify({ sub: 42 }))
    expect(decodeJwtSubject(`a.${payload}.c`)).toBeNull()
  })

  it('devuelve null para token sin 3 segmentos', () => {
    expect(decodeJwtSubject('sin-segmentos')).toBeNull()
  })

  it('devuelve null cuando el payload no es JSON válido', () => {
    expect(decodeJwtSubject(`a.${b64url('no-es-json')}.c`)).toBeNull()
  })
})
