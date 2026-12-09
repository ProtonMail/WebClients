import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'

import { TelemetryDocsEditorEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry'
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics'
import * as storage from '@proton/shared/lib/helpers/storage'
import type { Api } from '@proton/shared/lib/interfaces/Api'
import { ColorScheme, ThemeModeSetting } from '@proton/theme/constants'
import type { ThemeChoice } from '@proton/docs-shared/ThemeChoice'
import { useTheme } from '@proton/theme/ThemeProvider'
import { useFlagsStatus } from '@unleash/proxy-client-react'

import { useDocumentThemeBase } from './documentThemeBase'
import { useIsDarkThemeEnabled } from './flags'
import { useDocsSession } from '~/session/docsSession'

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

/** `editor`'s stored choice, following changes from this tab and others. */
function useStoredThemeChoice(editor: ThemedEditor): ThemeChoice {
  return useSyncExternalStore(subscribeToThemeChoice, () => readThemeChoice(editor))
}

/** Metabase's `theme` dimension: the theme an editor shows, System's resolved */
type ShownTheme = Exclude<ThemeChoice, 'system'>

type EditorThemeDimensions = {
  product: ThemedEditor
  /** The editor's Theme choice, also while `DocsDarkTheme` is off */
  setting: ThemeChoice
  theme: ShownTheme
}

/**
 * An editor theme event: `theme.in_use` once a document or sheet opens, `theme.changed` when someone picks another
 * option in its Theme item
 */
function reportEditorTheme(
  api: Api,
  event: TelemetryDocsEditorEvents.theme_in_use | TelemetryDocsEditorEvents.theme_changed,
  dimensions: EditorThemeDimensions,
) {
  void sendTelemetryReport({
    api,
    measurementGroup: TelemetryMeasurementGroups.docsEditor,
    event,
    dimensions,
    delay: false,
  })
}

/**
 * The theme an editor given a theme shows. System's is the computer's light or dark, as the page's ThemeProvider
 * tracks it, which is what the page shows for System (`useDocumentTheme`).
 */
function useShownTheme(): (editorTheme: ThemeChoice) => ShownTheme {
  const { colorScheme } = useTheme().information
  return useCallback(
    (editorTheme: ThemeChoice) => {
      if (editorTheme !== 'system') {
        return editorTheme
      }
      return colorScheme === ColorScheme.Dark ? 'dark' : 'light'
    },
    [colorScheme],
  )
}

/**
 * `editor`'s Theme choice, and the setter for a person's pick in its Theme item (Docs' menu, Sheets' File menu). A pick
 * of another option is stored and reported as `theme.changed`, with the new choice and the theme it shows; a pick of
 * the current one does nothing.
 */
export function useThemeChoice(editor: ThemedEditor): [ThemeChoice, (choice: ThemeChoice) => void] {
  const { api } = useDocsSession()
  const choice = useStoredThemeChoice(editor)
  const shownTheme = useShownTheme()
  const pickChoice = useCallback(
    (newChoice: ThemeChoice) => {
      if (newChoice === choice) {
        return
      }
      writeThemeChoice(editor, newChoice)
      reportEditorTheme(api, TelemetryDocsEditorEvents.theme_changed, {
        product: editor,
        setting: newChoice,
        theme: shownTheme(newChoice),
      })
    },
    [api, choice, editor, shownTheme],
  )
  return [choice, pickChoice]
}

const THEME_IN_USE_SENT_STORAGE_KEYS: Record<ThemedEditor, string> = {
  docs: 'docs-theme-in-use-sent',
  sheets: 'sheets-theme-in-use-sent',
}

/** The last `theme.in_use` this browser sent for a product: the local day, and what it said. */
type ThemeInUseSent = { day: string; setting: ThemeChoice; theme: ShownTheme }

/** Products sent for in this page load, where localStorage can't remember a send. */
const themeInUseSentThisPageLoad = new Set<ThemedEditor>()

function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function isStorageAvailable(): boolean {
  const probe = 'docs-storage-probe'
  try {
    window.localStorage.setItem(probe, probe)
    window.localStorage.removeItem(probe)
    return true
  } catch {
    return false
  }
}

function readThemeInUseSent(product: ThemedEditor): ThemeInUseSent | undefined {
  const stored = storage.getItem(THEME_IN_USE_SENT_STORAGE_KEYS[product])
  if (!stored) {
    return undefined
  }
  try {
    const sent = JSON.parse(stored) as Partial<ThemeInUseSent>
    return typeof sent.day === 'string' &&
      isThemeChoice(sent.setting) &&
      (sent.theme === 'light' || sent.theme === 'dark')
      ? { day: sent.day, setting: sent.setting, theme: sent.theme }
      : undefined
  } catch {
    return undefined
  }
}

/**
 * Whether `theme.in_use` should go out for `product` with these dimensions, remembering it if so: once a day per
 * browser and product, or again the same day once `setting` or `theme` differ from the last send. Without
 * localStorage, once per page load.
 */
function claimThemeInUseSend({ product, setting, theme }: EditorThemeDimensions): boolean {
  if (!isStorageAvailable()) {
    if (themeInUseSentThisPageLoad.has(product)) {
      return false
    }
    themeInUseSentThisPageLoad.add(product)
    return true
  }
  const day = localDay(new Date())
  const last = readThemeInUseSent(product)
  if (last && last.day === day && last.setting === setting && last.theme === theme) {
    return false
  }
  storage.setItem(THEME_IN_USE_SENT_STORAGE_KEYS[product], JSON.stringify({ day, setting, theme }))
  return true
}

/**
 * Reports `theme.in_use` when a document or sheet shows, once a day per browser and product (or again once its
 * `setting` or `theme` differ from the last send), so Metabase's rows are browser-days, not document opens. `setting`
 * is `product`'s Theme choice, `theme` the one `editorTheme` shows, where `editorTheme` is what the page gives the
 * editor (`useDocumentTheme`: light while `DocsDarkTheme` is off). Also while it's off, so Metabase sees usage change
 * as it rolls out. Waits for the flags to load (or fail): until then the editor is given light whatever the choice.
 * `shown` is false until the editor shows the document. Checked once per `documentKey`: a theme picked in the open
 * document is `theme.changed`'s, and shows in `theme.in_use` from the next document opened.
 */
export function useReportEditorThemeInUse({
  documentKey,
  shown,
  product,
  editorTheme,
}: {
  documentKey: string | undefined
  shown: boolean
  product: ThemedEditor
  editorTheme: ThemeChoice
}) {
  const { api } = useDocsSession()
  const setting = useStoredThemeChoice(product)
  const shownTheme = useShownTheme()
  const { flagsReady, flagsError } = useFlagsStatus()
  const flagsSettled = flagsReady || Boolean(flagsError)
  const checkedFor = useRef<string | undefined>(undefined)

  useEffect(() => {
    if (!documentKey || !shown || !flagsSettled || checkedFor.current === documentKey) {
      return
    }
    checkedFor.current = documentKey
    const dimensions = { product, setting, theme: shownTheme(editorTheme) }
    if (claimThemeInUseSend(dimensions)) {
      reportEditorTheme(api, TelemetryDocsEditorEvents.theme_in_use, dimensions)
    }
  }, [api, documentKey, shown, flagsSettled, product, setting, shownTheme, editorTheme])
}

/** The theme the editor of `editor`'s page gets: its choice, or Light while `DocsDarkTheme` is off. */
export function useEditorThemeFor(editor: ThemedEditor): ThemeChoice {
  const isDarkThemeEnabled = useIsDarkThemeEnabled()
  const choice = useStoredThemeChoice(editor)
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
