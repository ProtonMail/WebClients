import { useCallback, useLayoutEffect, useSyncExternalStore } from 'react'

import * as storage from '@proton/shared/lib/helpers/storage'
import { ThemeModeSetting } from '@proton/theme/constants'
import type { ThemeChoice } from '@proton/docs-shared/ThemeChoice'
import { useTheme } from '@proton/theme/ThemeProvider'

import { useDocumentThemeBase } from './documentThemeBase'
import { useIsDarkThemeEnabled } from './flags'

export type { ThemeChoice }

/** Docs and Sheets each remember their own choice. */
export type ThemedEditor = 'docs' | 'sheets'

const THEME_CHOICE_STORAGE_KEYS: Record<ThemedEditor, string> = {
  docs: 'docs-theme-choice',
  sheets: 'sheets-theme-choice',
}

const DEFAULT_THEME_CHOICE: ThemeChoice = 'light'

const THEME_MODES: Record<ThemeChoice, ThemeModeSetting> = {
  light: ThemeModeSetting.Light,
  dark: ThemeModeSetting.Dark,
  system: ThemeModeSetting.Auto,
}

export function getThemeMode(choice: ThemeChoice): ThemeModeSetting {
  return THEME_MODES[choice]
}

function isThemeChoice(value: unknown): value is ThemeChoice {
  return value === 'light' || value === 'dark' || value === 'system'
}

export function readThemeChoice(editor: ThemedEditor): ThemeChoice {
  const stored = storage.getItem(THEME_CHOICE_STORAGE_KEYS[editor])
  return isThemeChoice(stored) ? stored : DEFAULT_THEME_CHOICE
}

const themeChoiceListeners = new Set<() => void>()

function notifyThemeChoiceListeners() {
  themeChoiceListeners.forEach((listener) => listener())
}

export function writeThemeChoice(editor: ThemedEditor, choice: ThemeChoice) {
  storage.setItem(THEME_CHOICE_STORAGE_KEYS[editor], choice)
  notifyThemeChoiceListeners()
}

/** Other tabs of this browser follow a new choice too. */
function subscribeToThemeChoice(onChange: () => void) {
  themeChoiceListeners.add(onChange)
  window.addEventListener('storage', onChange)
  return () => {
    themeChoiceListeners.delete(onChange)
    window.removeEventListener('storage', onChange)
  }
}

export function useThemeChoice(editor: ThemedEditor): [ThemeChoice, (choice: ThemeChoice) => void] {
  const choice = useSyncExternalStore(subscribeToThemeChoice, () => readThemeChoice(editor))
  const setChoice = useCallback((newChoice: ThemeChoice) => writeThemeChoice(editor, newChoice), [editor])
  return [choice, setChoice]
}

/** The theme the editor of `editor`'s page gets: its choice, or Light while `DocsDarkTheme` is off. */
export function useEditorThemeFor(editor: ThemedEditor): ThemeChoice {
  const isDarkThemeEnabled = useIsDarkThemeEnabled()
  const [choice] = useThemeChoice(editor)
  return isDarkThemeEnabled ? choice : 'light'
}

/**
 * For a document or spreadsheet page: puts `editor`'s theme choice on the page around the editor while it's mounted,
 * as the mode of the app's own theme (`useDocumentThemeBase`), which it gives back when the page closes. Returns the
 * theme to give the editor. Never saved to the account.
 */
export function useDocumentTheme(editor: ThemedEditor): ThemeChoice {
  const theme = useEditorThemeFor(editor)
  const isDarkThemeEnabled = useIsDarkThemeEnabled()
  const { setThemeSetting } = useTheme()
  const base = useDocumentThemeBase()

  useLayoutEffect(() => {
    if (!isDarkThemeEnabled) {
      return
    }
    setThemeSetting({ ...base, Mode: getThemeMode(theme) })
    return () => setThemeSetting(base)
  }, [base, isDarkThemeEnabled, setThemeSetting, theme])

  return theme
}
