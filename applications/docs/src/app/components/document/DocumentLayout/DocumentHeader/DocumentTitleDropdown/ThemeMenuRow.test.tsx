import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { withDocsSession } from '~/session/testing'
import { readThemeChoice, writeThemeChoice } from '~/utils/editorTheme'
import { ThemeMenuRow } from './ThemeMenuRow'

vi.mock('@proton/shared/lib/helpers/metrics')

afterEach(() => {
  window.localStorage.clear()
})

async function openSubmenu() {
  await userEvent.click(screen.getByTestId('dropdown-theme'))
  return screen.findAllByRole('menuitemradio')
}

describe('ThemeMenuRow', () => {
  it('shows Light picked by default', () => {
    render(<ThemeMenuRow />, { wrapper: withDocsSession() })

    expect(screen.getByTestId('dropdown-theme')).toHaveTextContent('ThemeLight')
  })

  it.each([
    ['dark', 'Dark'],
    ['system', 'System'],
  ] as const)('shows the picked theme, %s, on the Theme item', (choice, shown) => {
    writeThemeChoice('docs', choice)
    render(<ThemeMenuRow />, { wrapper: withDocsSession() })

    expect(screen.getByTestId('dropdown-theme')).toHaveTextContent(`Theme${shown}`)
  })

  it('lists the options in a submenu, with the picked one checked', async () => {
    render(<ThemeMenuRow />, { wrapper: withDocsSession() })
    const options = await openSubmenu()

    expect(options.map((option) => option.textContent)).toEqual(['Light', 'Dark', 'Sync with system'])
    expect(options.map((option) => option.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false'])
  })

  it('remembers a pick for Docs alone', async () => {
    render(<ThemeMenuRow />, { wrapper: withDocsSession() })
    const options = await openSubmenu()

    await userEvent.click(within(options[1]).getByText('Dark'))

    expect(readThemeChoice('docs')).toBe('dark')
    expect(readThemeChoice('sheets')).toBe('light')
    expect(screen.getByTestId('dropdown-theme')).toHaveTextContent('ThemeDark')
  })
})
