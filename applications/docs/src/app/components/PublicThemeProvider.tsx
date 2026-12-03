import { useState } from 'react'
import type { ReactNode } from 'react'

import type { APP_NAMES } from '@proton/shared/lib/constants'
import { getStoredThemeString } from '@proton/theme/themeCookieStorage'
import ThemeProvider from '@proton/theme/ThemeProvider'
import { getParsedThemeSetting } from '@proton/theme/themes'

import { DocumentThemeBaseProvider } from '~/utils/documentThemeBase'

export type PublicThemeProviderProps = { children: ReactNode; appName: APP_NAMES }

/**
 * Public apps' theme provider. It never writes the theme to Proton's `Theme` cookie, which every Proton app on this
 * domain reads, so a public link's Docs or Sheets theme choice leaves the visitor's other apps alone. A document page
 * gives back the theme the app started with.
 */
export function PublicThemeProvider({ children, appName }: PublicThemeProviderProps) {
  const [initialThemeSetting] = useState(() => getParsedThemeSetting(getStoredThemeString()))
  return (
    <ThemeProvider appName={appName} persist={false} initialThemeSetting={initialThemeSetting}>
      <DocumentThemeBaseProvider value={initialThemeSetting}>{children}</DocumentThemeBaseProvider>
    </ThemeProvider>
  )
}
