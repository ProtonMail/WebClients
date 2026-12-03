import { createContext, useContext, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'

import type { ThemeChoice } from '@proton/docs-shared/ThemeChoice'

type EditorThemeContextValue = {
  /** As the client gave it: Sheets shows it in its File menu's Theme item. */
  theme: ThemeChoice
  /** The theme the editor is drawn in, with "system" resolved. */
  resolvedTheme: 'light' | 'dark'
  setTheme: (theme: ThemeChoice) => void
}

const EditorThemeContext = createContext<EditorThemeContextValue>({
  theme: 'light',
  resolvedTheme: 'light',
  setTheme: () => {},
})

const DARK_SCHEME = '(prefers-color-scheme: dark)'

function subscribeToColorScheme(onChange: () => void) {
  const query = window.matchMedia(DARK_SCHEME)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function useSystemIsDark() {
  return useSyncExternalStore(subscribeToColorScheme, () => window.matchMedia(DARK_SCHEME).matches)
}

export type EditorThemeProviderProps = { children: ReactNode; initialTheme: ThemeChoice }

export function EditorThemeProvider({ children, initialTheme }: EditorThemeProviderProps) {
  const [theme, setTheme] = useState(initialTheme)
  const systemIsDark = useSystemIsDark()
  const systemTheme = systemIsDark ? 'dark' : 'light'
  const resolvedTheme = theme === 'system' ? systemTheme : theme
  const value = useMemo(() => ({ theme, resolvedTheme, setTheme }), [theme, resolvedTheme])

  useLayoutEffect(() => {
    document.documentElement.dataset.themeMode = resolvedTheme
    document.documentElement.classList.toggle('rnc-dark', resolvedTheme === 'dark')
    document.documentElement.style.colorScheme = resolvedTheme
  }, [resolvedTheme])

  return <EditorThemeContext.Provider value={value}>{children}</EditorThemeContext.Provider>
}

export function useEditorTheme() {
  return useContext(EditorThemeContext)
}
