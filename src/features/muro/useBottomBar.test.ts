import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useBottomBar } from './useBottomBar'

describe('useBottomBar (SCRUM-205)', () => {
  it('sin la barra montada no toca el documento y no suma alto', () => {
    const { result, unmount } = renderHook(() => useBottomBar({ current: null }, { current: null }))
    expect(result.current).toEqual({ dock: 0, strip: 0 })
    expect(document.documentElement.style.scrollPaddingBottom).toBe('')
    unmount()
    expect(document.documentElement.style.scrollPaddingBottom).toBe('')
  })
})
