import { createContext, useContext, useMemo } from 'react'
import type { ReactNode } from 'react'

import type { ThemeSetting } from '@proton/theme/themes'
import { getDefaultThemeSetting, PROTON_DEFAULT_THEME_SETTINGS } from '@proton/theme/themes'

import { useDocsSession } from '~/session/docsSession'

/**
 * The theme a document page puts the choice's mode on, and gives back when it closes: each app's own, never a snapshot
 * of the page's theme, which a document page may have changed already.
 */
const DocumentThemeBaseContext = createContext<ThemeSetting | undefined>(undefined)

export type DocumentThemeBaseProviderProps = { value: ThemeSetting; children: ReactNode }

export function DocumentThemeBaseProvider({ value, children }: DocumentThemeBaseProviderProps) {
  return <DocumentThemeBaseContext.Provider value={value}>{children}</DocumentThemeBaseContext.Provider>
}

export type AccountDocumentThemeBaseProps = { children: ReactNode }

/** The signed-in app's: the account's theme, as `ThemeInjector` derives it from the user's settings. */
export function AccountDocumentThemeBase({ children }: AccountDocumentThemeBaseProps) {
  const userSettings = useDocsSession().useUserSettings()
  const value = useMemo(
    () =>
      userSettings.Theme && 'Mode' in userSettings.Theme
        ? userSettings.Theme
        : getDefaultThemeSetting(userSettings.ThemeType),
    [userSettings.Theme, userSettings.ThemeType],
  )
  return <DocumentThemeBaseProvider value={value}>{children}</DocumentThemeBaseProvider>
}

/** Proton's default theme outside a provider, as in the viewers' tests, rather than throwing. */
export function useDocumentThemeBase(): ThemeSetting {
  return useContext(DocumentThemeBaseContext) ?? PROTON_DEFAULT_THEME_SETTINGS
}
