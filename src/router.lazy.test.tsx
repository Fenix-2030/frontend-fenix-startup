import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { ROUTES } from './constants/routes'
import { lazyPageOf } from './lib/lazyPage'
import { PROTECTED_ROUTES, routes } from './router'

/**
 * SCRUM-190 · Qué va en chunk aparte: login, registro y todas las privadas; la raíz `/` queda en la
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

  it.each([ROUTES.login, ROUTES.register])('%s: la página es un chunk diferido dentro de RouteBoundary', (path) => {
    expect(findLazy(elementOf(path))).not.toBeNull()
  })

  it('/ (landing) queda en la entrada', () => {
    expect(findLazy(elementOf(ROUTES.home))).toBeNull()
  })

  it('cada ruta privada envuelve su página en RequireAuth + RouteBoundary con el mismo tone', () => {
    for (const { path, page, tone } of PROTECTED_ROUTES) {
      const element = elementOf(path)
      expect(findLazy(element), path).toBe(page)
      const html = JSON.stringify(element, (key, value: unknown) => (key === '_owner' || key === '_store' ? undefined : value))
      expect(html, path).toContain(`"tone":"${tone}"`)
    }
  })
})
