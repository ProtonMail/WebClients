import { render } from '@testing-library/react'
import { useLayoutEffect } from 'react'

import { APPS } from '@proton/shared/lib/constants'
import { ThemeModeSetting } from '@proton/theme/constants'
import { useTheme } from '@proton/theme/ThemeProvider'
import { PROTON_DEFAULT_THEME_SETTINGS } from '@proton/theme/themes'

import { PublicThemeProvider } from './PublicThemeProvider'

function PicksDark() {
  const { setThemeSetting } = useTheme()
  useLayoutEffect(() => {
    setThemeSetting({ ...PROTON_DEFAULT_THEME_SETTINGS, Mode: ThemeModeSetting.Dark })
  }, [setThemeSetting])
  return null
}

describe('PublicThemeProvider', () => {
  it("leaves Proton's Theme cookie, which the visitor's other apps read, alone", () => {
    document.cookie = 'Theme=visitor-theme; path=/'

    render(
      <PublicThemeProvider appName={APPS.PROTONDOCS}>
        <PicksDark />
      </PublicThemeProvider>,
    )

    expect(document.cookie).toContain('Theme=visitor-theme')
  })
})
