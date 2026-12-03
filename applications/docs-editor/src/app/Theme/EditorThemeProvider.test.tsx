import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'

import { EditorThemeProvider, useEditorTheme } from './EditorThemeProvider'

let systemIsDark = false
const listeners = new Set<() => void>()

beforeEach(() => {
  systemIsDark = false
  vi.spyOn(window, 'matchMedia').mockImplementation(
    () =>
      ({
        get matches() {
          return systemIsDark
        },
        addEventListener: (_: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
      }) as unknown as MediaQueryList,
  )
})

afterEach(() => {
  listeners.clear()
  vi.restoreAllMocks()
})

function renderEditorTheme() {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <EditorThemeProvider initialTheme="light">{children}</EditorThemeProvider>
  )
  return renderHook(() => useEditorTheme(), { wrapper }).result
}

describe('EditorThemeProvider', () => {
  it('draws the editor in the theme the client sets', () => {
    const result = renderEditorTheme()

    act(() => result.current.setTheme('dark'))

    expect(result.current.resolvedTheme).toBe('dark')
    expect(document.documentElement.dataset.themeMode).toBe('dark')
  })

  it("follows the computer's setting on System, as it changes", () => {
    const result = renderEditorTheme()

    act(() => result.current.setTheme('system'))
    expect(result.current.resolvedTheme).toBe('light')

    act(() => {
      systemIsDark = true
      listeners.forEach((listener) => listener())
    })

    expect(result.current.theme).toBe('system')
    expect(result.current.resolvedTheme).toBe('dark')
    expect(document.documentElement.classList.contains('rnc-dark')).toBe(true)
  })
})
