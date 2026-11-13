import { screen, waitFor } from '@testing-library/react'
import type userEvent from '@testing-library/user-event'
import { expect } from 'vitest'
import type { Comuna } from '../services/comunas'

/** Catálogo reducido de comunas para tests (ordenado como el BE, collation es). */
export const COMUNAS_FIXTURE: Comuna[] = [
  { id: 'la-florida', nombre: 'La Florida' },
  { id: 'las-condes', nombre: 'Las Condes' },
  { id: 'macul', nombre: 'Macul' },
  { id: 'maipu', nombre: 'Maipú' },
  { id: 'nunoa', nombre: 'Ñuñoa' },
  { id: 'penalolen', nombre: 'Peñalolén' },
  { id: 'providencia', nombre: 'Providencia' },
  { id: 'santiago', nombre: 'Santiago' },
]

export const NUNOA: Comuna = { id: 'nunoa', nombre: 'Ñuñoa' }
export const PROVIDENCIA: Comuna = { id: 'providencia', nombre: 'Providencia' }

type User = ReturnType<typeof userEvent.setup>

/** Espera a que el combobox esté habilitado (catálogo cargado). */
export async function findReadyCombobox(name: string): Promise<HTMLElement> {
  const input = await screen.findByRole('combobox', { name })
  await waitFor(() => expect(input).toBeEnabled())
  return input
}

/**
 * Escribe en el combobox, elige la opción por nombre visible y cierra la lista con Escape, como
 * haría el usuario antes de seguir con el formulario. Con la lista abierta, el Combobox de Base UI
 * (SCRUM-136) deja `aria-hidden` el resto de la página, así que las consultas por rol no lo verían.
 */
export async function pickComuna(user: User, label: string, search: string, option: string): Promise<void> {
  const input = await findReadyCombobox(label)
  await user.type(input, search)
  await user.click(screen.getByRole('option', { name: option }))
  if (input.getAttribute('aria-expanded') === 'true') {
    await user.keyboard('{Escape}')
  }
}
