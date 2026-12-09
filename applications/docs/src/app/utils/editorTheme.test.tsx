import { act, render, renderHook } from '@testing-library/react'
import { type ContextType, type ReactNode, useCallback, useMemo, useState } from 'react'

import { ThemeModeSetting } from '@proton/theme/constants'

import { ThemeContext } from '@proton/theme/ThemeProvider'
import { PROTON_DEFAULT_THEME_SETTINGS, type ThemeSetting } from '@proton/theme/themes'

import { DocumentThemeBaseProvider } from './documentThemeBase'
import { getThemeMode, readThemeChoice, useDocumentTheme, useThemeChoice, writeThemeChoice } from './editorTheme'

let isDarkThemeEnabled = true
vi.mock('./flags', () => ({ useIsDarkThemeEnabled: () => isDarkThemeEnabled }))
// Reports go nowhere: the session's API is a mock
vi.mock('~/session/docsSession', () => ({ useDocsSession: () => ({ api: vi.fn() }) }))

afterEach(() => {
  window.localStorage.clear()
})

describe('readThemeChoice', () => {
  it('is Light until a choice is made', () => {
    expect(readThemeChoice('docs')).toBe('light')
  })

  it('ignores a stored value that is no choice', () => {
    window.localStorage.setItem('docs-theme-choice', 'purple')
    expect(readThemeChoice('docs')).toBe('light')
  })
})

describe('useThemeChoice', () => {
  it('remembers Docs and Sheets choices separately', () => {
    const docs = renderHook(() => useThemeChoice('docs'))
    const sheets = renderHook(() => useThemeChoice('sheets'))

    act(() => docs.result.current[1]('dark'))

    expect(docs.result.current[0]).toBe('dark')
    expect(sheets.result.current[0]).toBe('light')
    expect(readThemeChoice('docs')).toBe('dark')
  })

  it('follows a choice made in another tab', () => {
    const { result } = renderHook(() => useThemeChoice('docs'))

    act(() => {
      window.localStorage.setItem('docs-theme-choice', 'system')
      window.dispatchEvent(new StorageEvent('storage', { key: 'docs-theme-choice' }))
    })

    expect(result.current[0]).toBe('system')
  })
})

describe('getThemeMode', () => {
  it('makes System follow the computer', () => {
    expect(getThemeMode('light')).toBe(ThemeModeSetting.Light)
    expect(getThemeMode('dark')).toBe(ThemeModeSetting.Dark)
    expect(getThemeMode('system')).toBe(ThemeModeSetting.Auto)
  })
})

describe('useDocumentTheme', () => {
  const base = { ...PROTON_DEFAULT_THEME_SETTINGS, FontSize: 12 }
  const setThemeSetting = vi.fn()

  function DocumentPage() {
    useDocumentTheme('sheets')
    return null
  }

  /** The page's theme, as ThemeProvider keeps it: what a document page sets is what the next render reads. */
  function App({ children }: { children: ReactNode }) {
    const [settings, setSettings] = useState<ThemeSetting>(base)
    const set = useCallback((next: ThemeSetting) => {
      setThemeSetting(next)
      setSettings(next)
    }, [])
    const theme = useMemo(
      () => ({ settings, setThemeSetting: set }) as unknown as ContextType<typeof ThemeContext>,
      [settings, set],
    )
    return (
      <ThemeContext.Provider value={theme}>
        <DocumentThemeBaseProvider value={base}>{children}</DocumentThemeBaseProvider>
      </ThemeContext.Provider>
    )
  }

  afterEach(() => {
    isDarkThemeEnabled = true
    setThemeSetting.mockClear()
  })

  it("gives the editor its choice, and puts it on the app's theme as the mode", () => {
    writeThemeChoice('sheets', 'system')
    const page = renderHook(() => useDocumentTheme('sheets'), { wrapper: App })

    expect(page.result.current).toBe('system')
    expect(setThemeSetting).toHaveBeenLastCalledWith({ ...base, Mode: ThemeModeSetting.Auto })

    act(() => writeThemeChoice('sheets', 'dark'))
    expect(page.result.current).toBe('dark')
    expect(setThemeSetting).toHaveBeenLastCalledWith({ ...base, Mode: ThemeModeSetting.Dark })
  })

  it("gives the app's theme back when the page closes", () => {
    writeThemeChoice('sheets', 'dark')
    const page = render(<DocumentPage />, { wrapper: App })

    page.unmount()

    expect(setThemeSetting).toHaveBeenLastCalledWith(base)
  })

  it("gives the app's theme back after the page was mounted again, as doc2's retry does", () => {
    writeThemeChoice('sheets', 'dark')
    const page = render(<DocumentPage key="attempt-1" />, { wrapper: App })
    page.rerender(<DocumentPage key="attempt-2" />)

    page.rerender(<></>)

    expect(setThemeSetting).toHaveBeenLastCalledWith(base)
  })

  it('keeps the choice when the account theme changes while the page is open', () => {
    writeThemeChoice('sheets', 'dark')
    const accountTheme = { ...base, FontSize: 14 }
    function AccountChanges({ children, theme }: { children: ReactNode; theme: ThemeSetting }) {
      return (
        <App>
          <DocumentThemeBaseProvider value={theme}>{children}</DocumentThemeBaseProvider>
        </App>
      )
    }
    const page = render(
      <AccountChanges theme={base}>
        <DocumentPage />
      </AccountChanges>,
    )

    page.rerender(
      <AccountChanges theme={accountTheme}>
        <DocumentPage />
      </AccountChanges>,
    )

    expect(setThemeSetting).toHaveBeenLastCalledWith({ ...accountTheme, Mode: ThemeModeSetting.Dark })
  })

  it('gives the editor Light and leaves the page alone while DocsDarkTheme is off', () => {
    isDarkThemeEnabled = false
    writeThemeChoice('sheets', 'dark')
    const page = renderHook(() => useDocumentTheme('sheets'), { wrapper: App })

    expect(page.result.current).toBe('light')
    expect(setThemeSetting).not.toHaveBeenCalled()
  })
})
