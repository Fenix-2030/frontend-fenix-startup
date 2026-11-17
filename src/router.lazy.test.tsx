import { Fragment, isValidElement, type ReactElement, type ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { RequireAuth } from './components/RequireAuth'
import { RouteBoundary } from './components/RouteBoundary'
import { ROUTES } from './constants/routes'
import { lazyPageOf } from './lib/lazyPage'
import { PROTECTED_ROUTES, routes } from './router'

/**
 * SCRUM-190 · Qué va en chunk aparte: login, registro, invitación (SCRUM-194) y todas las privadas;
 * la raíz `/` queda en la
 * entrada (diferirla suma un viaje de red antes del LCP de la landing).
 */

/** Primer elemento diferido dentro de un árbol de elementos (RouteBoundary, RequireAuth…). */
function findLazy(node: ReactNode): ReactElement | null {
  if (!isValidElement<{ children?: ReactNode }>(node)) return null
  if (lazyPageOf(node) !== null) return node
  const children = ([] as ReactNode[]).concat(node.props.children ?? [])
  for (const child of children) {
    const found = findLazy(child)
    if (found !== null) return found
  }
  return null
}

const pages = routes[0].children

function elementOf(path: string): ReactNode {
  return pages.find((route) => route.path === path)?.element
}

describe('router · code-splitting por ruta (SCRUM-190)', () => {
  it.each(PROTECTED_ROUTES.map((r) => [r.path, r.page] as const))('%s: la página es un chunk diferido', (_path, page) => {
    expect(lazyPageOf(page)).not.toBeNull()
  })

  it.each([ROUTES.login, ROUTES.register, ROUTES.invite])('%s: la página es un chunk diferido dentro de RouteBoundary', (path) => {
    expect(findLazy(elementOf(path))).not.toBeNull()
  })

  it('/ (landing) queda en la entrada', () => {
    expect(findLazy(elementOf(ROUTES.home))).toBeNull()
  })

  it.each(PROTECTED_ROUTES.map((r) => [r.path, r.tone, r.page] as const))(
    '%s: RequireAuth(tone %s) > RouteBoundary(mismo tone) > página diferida',
    (path, tone, page) => {
      const element = elementOf(path)
      if (!isValidElement<{ children?: ReactNode }>(element)) throw new Error(`${path}: sin element`)
      expect(element.type).toBe(Fragment)
      const guard = ([] as ReactNode[])
        .concat(element.props.children)
        .find((child): child is ReactElement<{ tone: string; children: ReactNode }> => isValidElement(child) && child.type === RequireAuth)
      expect(guard, `${path}: falta RequireAuth`).toBeDefined()
      expect(guard?.props.tone).toBe(tone)

      const boundary = guard?.props.children
      if (!isValidElement<{ tone: string; children: ReactNode }>(boundary)) throw new Error(`${path}: RequireAuth sin hijo`)
      expect(boundary.type, `${path}: la página no está dentro de RouteBoundary`).toBe(RouteBoundary)
      expect(boundary.props.tone).toBe(tone)
      expect(boundary.props.children).toBe(page)
    },
  )

  it.each([ROUTES.login, ROUTES.register, ROUTES.invite])('%s: RouteBoundary(tone pizarra) > página diferida', (path) => {
    const element = elementOf(path)
    if (!isValidElement<{ tone: string; children: ReactNode }>(element)) throw new Error(`${path}: sin element`)
    expect(element.type, `${path}: la página no está dentro de RouteBoundary`).toBe(RouteBoundary)
    expect(element.props.tone).toBe('pizarra')
    expect(lazyPageOf(element.props.children as ReactElement)).not.toBeNull()
  })
})
