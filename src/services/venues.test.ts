import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { archiveVenue, createVenue, getVenue, getVenueOccupancy, listVenues, updateVenue } from './venues'
import type { VenueCreatePayload } from './venues'
import venuesSource from './venues.ts?raw'

const baseUrl = 'https://api.fenix.example'

function jsonResponse(data: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    text: async () => JSON.stringify(data),
  }
}

describe('venues service', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_URL', baseUrl)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('createVenue hace POST con Bearer y body exacto, y desempaqueta el envelope', async () => {
    const detail = {
      id: 'v-1',
      name: 'Cancha Los Robles',
      sports: ['futbol'],
      city: 'Córdoba',
      address: 'Av. Siempre Viva 742',
      photos: [],
      lat: null,
      lng: null,
      archived: false,
      createdAt: '2026-10-20T00:00:00.000Z',
      updatedAt: '2026-10-20T00:00:00.000Z',
      owner: { id: 'usr-1', nombre: 'Ana' },
    }
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ status: 'success', data: detail }))
    vi.stubGlobal('fetch', fetchMock)

    const payload: VenueCreatePayload = {
      name: 'Cancha Los Robles',
      sports: ['futbol'],
      city: 'Córdoba',
      address: 'Av. Siempre Viva 742',
    }
    const result = await createVenue(payload, 'at-1')

    expect(result).toEqual(detail)
    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/venues`,
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer at-1' }),
        body: JSON.stringify(payload),
      }),
    )
  })

  it('listVenues arma la query con los filtros presentes (city/sport/limit/offset)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ status: 'success', data: { venues: [], total: 0, limit: 20, offset: 0 } }))
    vi.stubGlobal('fetch', fetchMock)

    await listVenues({ city: 'Córdoba', sport: 'futbol', limit: 20, offset: 0 }, 'at-1')

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/venues?city=C%C3%B3rdoba&sport=futbol&limit=20&offset=0`,
      expect.objectContaining({ method: 'GET' }),
    )
  })

  it('SCRUM-76: listVenues envía comunaId junto con forTeamId', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ status: 'success', data: { venues: [], total: 0, limit: 12, offset: 0 } }))
    vi.stubGlobal('fetch', fetchMock)

    await listVenues({ sport: 'futbol', forTeamId: 't-1', comunaId: 'nunoa', limit: 12, offset: 0 }, 'at-1')

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/venues?sport=futbol&forTeamId=t-1&comunaId=nunoa&limit=12&offset=0`,
      expect.objectContaining({ method: 'GET' }),
    )
  })

  it('listVenues omite los filtros vacíos y los que no se pasan', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ status: 'success', data: { venues: [], total: 0, limit: 20, offset: 0 } }))
    vi.stubGlobal('fetch', fetchMock)

    await listVenues({ city: '  ', sport: undefined }, 'at-1')

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/venues`,
      expect.objectContaining({ method: 'GET' }),
    )
  })

  it('listVenues reenvía la señal de aborto', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ status: 'success', data: { venues: [], total: 0, limit: 20, offset: 0 } }))
    vi.stubGlobal('fetch', fetchMock)
    const controller = new AbortController()

    await listVenues({}, 'at-1', controller.signal)

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/venues`,
      expect.objectContaining({ signal: controller.signal }),
    )
  })

  it('getVenue hace GET con Bearer y desempaqueta el envelope', async () => {
    const detail = {
      id: 'v-1',
      name: 'Cancha Los Robles',
      sports: ['futbol'],
      city: 'Córdoba',
      address: 'Av. Siempre Viva 742',
      photos: [],
      lat: null,
      lng: null,
      archived: false,
      createdAt: '2026-10-20T00:00:00.000Z',
      updatedAt: '2026-10-20T00:00:00.000Z',
      owner: { id: 'usr-1', nombre: 'Ana' },
    }
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ status: 'success', data: detail }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await getVenue('v-1', 'at-1')

    expect(result).toEqual(detail)
    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/venues/v-1`,
      expect.objectContaining({ method: 'GET', headers: expect.objectContaining({ Authorization: 'Bearer at-1' }) }),
    )
  })

  it.each([
    ['solo el precio por hora', { price: { perHour: 25000 } }],
    ['precio con formato y detalle', { price: { perHour: 25000, format: 'f7' as const, note: 'Incluye petos' } }],
    ['quitar el precio', { price: null }],
  ])('SCRUM-223 · updateVenue envía `price` tal cual (%s)', async (_label, payload) => {
    const detail = { id: 'v-1', price: payload.price === null ? null : { format: null, note: null, ...payload.price } }
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ status: 'success', data: detail }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await updateVenue('v-1', payload, 'at-1')

    expect(result.price).toEqual(detail.price)
    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/venues/v-1`,
      expect.objectContaining({
        method: 'PATCH',
        headers: expect.objectContaining({ Authorization: 'Bearer at-1' }),
        body: JSON.stringify(payload),
      }),
    )
  })

  it('SCRUM-223 · getVenue: un backend que aún no devuelve `price` deja la clave ausente', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ status: 'success', data: { id: 'v-1', name: 'Cancha' } }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await getVenue('v-1', 'at-1')

    expect(result.price).toBeUndefined()
  })

  it('updateVenue hace PATCH con el payload parcial', async () => {
    const detail = {
      id: 'v-1',
      name: 'Nuevo nombre',
      sports: ['futbol'],
      city: 'Rosario',
      address: 'Av. Siempre Viva 742',
      photos: [],
      lat: null,
      lng: null,
      archived: false,
      createdAt: '2026-10-20T00:00:00.000Z',
      updatedAt: '2026-10-20T01:00:00.000Z',
      owner: { id: 'usr-1', nombre: 'Ana' },
    }
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ status: 'success', data: detail }))
    vi.stubGlobal('fetch', fetchMock)

    const payload = { name: 'Nuevo nombre', city: 'Rosario' }
    const result = await updateVenue('v-1', payload, 'at-1')

    expect(result).toEqual(detail)
    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/venues/v-1`,
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify(payload) }),
    )
  })

  it('updateVenue acepta lat/lng null para limpiar', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        status: 'success',
        data: {
          id: 'v-1',
          name: 'x',
          sports: [],
          city: 'x',
          address: 'xxxxx',
          photos: [],
          lat: null,
          lng: null,
          archived: false,
          createdAt: '2026-10-20T00:00:00.000Z',
          updatedAt: '2026-10-20T00:00:00.000Z',
          owner: { id: 'usr-1', nombre: 'A' },
        },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await updateVenue('v-1', { lat: null, lng: null }, 'at-1')

    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/venues/v-1`,
      expect.objectContaining({ body: JSON.stringify({ lat: null, lng: null }) }),
    )
  })

  it('archiveVenue hace DELETE y resuelve para 204', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204, statusText: 'No Content', text: async () => '' })
    vi.stubGlobal('fetch', fetchMock)

    await expect(archiveVenue('v-1', 'at-1')).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/api/venues/v-1`,
      expect.objectContaining({ method: 'DELETE', headers: expect.objectContaining({ Authorization: 'Bearer at-1' }) }),
    )
  })

  it('propaga el ApiError con message y errors[] del envelope de error', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      json: async () => ({
        status: 'error',
        message: 'Datos de cancha inválidos',
        errors: [{ field: 'name', message: 'El nombre es obligatorio' }],
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(createVenue({ name: '', sports: [], city: '', address: '' }, 'at-1')).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      message: 'Datos de cancha inválidos',
      errors: [{ field: 'name', message: 'El nombre es obligatorio' }],
    })
  })

  it('codifica el venueId con encodeURIComponent en getVenue/updateVenue/archiveVenue', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204, statusText: 'No Content', text: async () => '' })
    vi.stubGlobal('fetch', fetchMock)
    const weirdId = 'a/b?c#d'
    const encoded = encodeURIComponent(weirdId)

    await getVenue(weirdId, 'at-1').catch(() => undefined)
    await updateVenue(weirdId, { name: 'x' }, 'at-1').catch(() => undefined)
    await archiveVenue(weirdId, 'at-1')

    const urls = fetchMock.mock.calls.map((call) => call[0])
    expect(urls).toEqual([
      `${baseUrl}/api/venues/${encoded}`,
      `${baseUrl}/api/venues/${encoded}`,
      `${baseUrl}/api/venues/${encoded}`,
    ])
  })

  describe('getVenueOccupancy (SCRUM-24)', () => {
    const occupancy = {
      venueId: 'v-1',
      from: '2030-11-15',
      days: 2,
      blocks: [{ startAt: '2030-11-15T22:00:00.000Z', endAt: '2030-11-15T23:00:00.000Z' }],
    }

    it('GET con from, days=2 por defecto, Bearer y AbortSignal; desempaqueta el envelope', async () => {
      const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ status: 'success', data: occupancy }))
      vi.stubGlobal('fetch', fetchMock)
      const controller = new AbortController()

      const result = await getVenueOccupancy('at-1', 'v-1', { from: '2030-11-15' }, controller.signal)

      expect(result).toEqual(occupancy)
      expect(fetchMock).toHaveBeenCalledWith(
        `${baseUrl}/api/venues/v-1/occupancy?from=2030-11-15&days=2`,
        expect.objectContaining({
          method: 'GET',
          signal: controller.signal,
          headers: expect.objectContaining({ Authorization: 'Bearer at-1' }),
        }),
      )
    })

    it('respeta days explícito y codifica el venueId', async () => {
      const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ status: 'success', data: occupancy }))
      vi.stubGlobal('fetch', fetchMock)
      await getVenueOccupancy('at-1', 'a/b', { from: '2030-11-15', days: 7 })
      expect(fetchMock.mock.calls[0][0]).toBe(`${baseUrl}/api/venues/a%2Fb/occupancy?from=2030-11-15&days=7`)
    })

    it('404 "Cancha no encontrada" → ApiError', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        statusText: 'Not Found',
        json: async () => ({ status: 'error', message: 'Cancha no encontrada' }),
      })
      vi.stubGlobal('fetch', fetchMock)
      await expect(getVenueOccupancy('at-1', 'v-x', { from: '2030-11-15' })).rejects.toMatchObject({
        name: 'ApiError',
        status: 404,
        message: 'Cancha no encontrada',
      })
    })
  })
})

describe('SCRUM-127 AC-6: capas', () => {
  it('services/venues.ts no importa desde utils/', () => {
    expect(venuesSource).not.toMatch(/from '\.\.\/utils\//)
  })
})
