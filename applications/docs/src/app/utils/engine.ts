import { useFlagsStatus } from '@unleash/proxy-client-react'
import { useEffect } from 'react'

import { versionCookieAtLoad } from '@proton/account/earlyAccess/versionCookie'
import OpenTracer from '@proton/docs-shared/Tracer/Module'
import { isDevOrBlack } from '@proton/shared/lib/env'
import { setSentryTags } from '@proton/shared/lib/helpers/sentry'
import { useFlag } from '@proton/unleash/useFlag'

import config from '~/config'
import { isPinActive, readFallbackPin, reportPinnedFallbackOnce } from './engineFallback'
import { useIsSheetsRealtimeSdkEnabled } from './flags'

/**
 * The engine a page load opens a text document on: `v0` the legacy one (docs-core), `v1` doc2 (the realtime SDK). These
 * are the names people see, in Sentry, in traces and in the `docs-engine` override, never "legacy" or "doc2".
 */
export type Engine = 'v0' | 'v1'

/**
 * Why the load got its engine:
 * - `sheet`: a spreadsheet, which only v0 opens;
 * - `override`: the browser's `docs-engine` (`ENGINE_STORAGE_KEY`), `v0` or `v1`, honoured only in dev, on black and on
 *   the alpha release channel (`isEngineOverrideHonoured`);
 * - `fallback`: v1 crashed in this browser, which pinned v0 (`engineFallback.ts`);
 * - `flag`: `DocsRealtimeSdkEnabled`, on for v1, off (or failed) for v0.
 */
export type EngineChoice = { engine: Engine; reason: 'sheet' | 'override' | 'fallback' | 'flag' }

/**
 * The browser's own override, `v0` or `v1` in localStorage, for every load in that browser where it is honoured: the
 * debug menu's Engine setting (`EngineSetting`) stores it, and the Docs e2e suite sets `v0`, so its tests, which open
 * documents from the homepage, Drive and public links too, run on legacy whatever the flag says. Never in the URL, so
 * links people share never carry an engine.
 */
const ENGINE_STORAGE_KEY = 'docs-engine'

/** What decides a load's engine, read once, when the flags are ready or have failed */
export type EngineInputs = {
  search: string
  /** The browser's `docs-engine` (`ENGINE_STORAGE_KEY`), if any */
  storedOverride: string | null
  /** `DocsRealtimeSdkEnabled` */
  isRealtimeSdkEnabled: boolean
  isDevOrBlack: boolean
  /**
   * The load runs the alpha release, as the early-access `Tag` cookie said at load (`versionCookieAtLoad`, as the editor
   * frame and Sentry's `appTag` read it). Signed in, the boot's early-access check (`bootstrap.postLoad`) resets a cookie
   * the account's own channel doesn't allow, and reloads, before the app renders.
   */
  isAlphaChannel: boolean
  /** v1 crashed in this browser, on this app version, and pinned v0 (`engineFallback.ts`) */
  isFallbackPinned: boolean
}

export function chooseEngine({
  search,
  storedOverride,
  isRealtimeSdkEnabled,
  isDevOrBlack,
  isAlphaChannel,
  isFallbackPinned,
}: EngineInputs): EngineChoice {
  const params = new URLSearchParams(search)
  // `/new?type=spreadsheet` and a link that names a sheet: only v0 opens spreadsheets
  const type = params.get('type')
  if (type === 'sheet' || type === 'spreadsheet') {
    return { engine: 'v0', reason: 'sheet' }
  }
  if (honoursOverride({ isDevOrBlack, isAlphaChannel }) && isEngine(storedOverride)) {
    return { engine: storedOverride, reason: 'override' }
  }
  // After the override, so QA still reaches v1 in a browser that fell back
  if (isFallbackPinned) {
    return { engine: 'v0', reason: 'fallback' }
  }
  return { engine: flagEngine(isRealtimeSdkEnabled), reason: 'flag' }
}

function honoursOverride({ isDevOrBlack, isAlphaChannel }: Pick<EngineInputs, 'isDevOrBlack' | 'isAlphaChannel'>) {
  return isDevOrBlack || isAlphaChannel
}

function isEngine(value: string | null): value is Engine {
  return value === 'v0' || value === 'v1'
}

function flagEngine(isRealtimeSdkEnabled: boolean): Engine {
  return isRealtimeSdkEnabled ? 'v1' : 'v0'
}

/** What decides whether this load honours the override, as useEngine reads it */
function readOverrideGate() {
  return { isDevOrBlack: isDevOrBlack(), isAlphaChannel: versionCookieAtLoad === 'alpha' }
}

/** Whether this load honours the browser's `docs-engine`: in dev, on black and on the alpha release channel */
export function isEngineOverrideHonoured(): boolean {
  return honoursOverride(readOverrideGate())
}

// Per page load: once picked, the engine stays, whatever the flags do later, and across the app's own navigations,
// which may remount the page that picked it.
let picked: EngineChoice | undefined
// The engine this load would have without the override, for the debug menu's Default
let pickedDefaultEngine: Engine | undefined

/** The load's engine, once picked */
export function getPickedEngine(): EngineChoice | undefined {
  return picked
}

/**
 * The engine this load would be on without the override, once picked: the flag's, or v0 after a fallback. What the
 * debug menu's Default gives, even when the override decided the load.
 */
export function getPickedDefaultEngine(): Engine | undefined {
  return pickedDefaultEngine
}

/** Only for tests: a new page load */
export function resetPickedEngineForTests() {
  picked = undefined
  pickedDefaultEngine = undefined
  tagged = undefined
  taggedListeners.clear()
}

function pickEngine(inputs: EngineInputs): EngineChoice {
  if (!picked) {
    picked = chooseEngine(inputs)
    pickedDefaultEngine = chooseEngine({ ...inputs, storedOverride: null }).engine
  }
  return picked
}

/**
 * Picks the load's engine once Unleash is ready or has failed, then keeps it for the rest of the load. Unleash is ready
 * at once when flags are cached from the previous visit, so a load runs on the flags its previous fetch got, and a
 * change in Unleash reaches the next load after the flags' next refresh. Undefined while the flags are loading.
 */
export function useEngine({ search }: { search: string }): EngineChoice | undefined {
  const isRealtimeSdkEnabled = useFlag('DocsRealtimeSdkEnabled')
  const { flagsReady, flagsError } = useFlagsStatus()

  const choice =
    picked ??
    (flagsReady || flagsError
      ? pickEngine({
          search,
          storedOverride: readStoredOverride(),
          isRealtimeSdkEnabled,
          ...readOverrideGate(),
          isFallbackPinned: isPinActive(readFallbackPin(), { now: Date.now(), appVersion: config.APP_VERSION }),
        })
      : undefined)

  useEffect(() => {
    if (choice) {
      tagEngine(choice)
    }
  }, [choice])

  return choice
}

function readStoredOverride(key = ENGINE_STORAGE_KEY): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

// Sheets
// ------

/** `docs-engine`'s counterpart for sheets: a key of its own, so trying text documents on v1 leaves sheets on v0 */
const SHEETS_ENGINE_STORAGE_KEY = 'sheets-engine'

/** False until v1 opens sheets (R-655): until then every sheet opens on v0, whatever the flag or the override say */
const isSheetsOnV1Ready: boolean = false

export type SheetEngineInputs = {
  /** The browser's `sheets-engine` */
  storedOverride: string | null
  /** `SheetsRealtimeSdkEnabled` */
  isSheetsRealtimeSdkEnabled: boolean
  isDevOrBlack: boolean
  isAlphaChannel: boolean
  isSheetsOnV1Ready: boolean
}

/** As `chooseEngine` for a text document, without the fallback pin yet (R-663) */
export function chooseSheetEngine({
  storedOverride,
  isSheetsRealtimeSdkEnabled,
  isDevOrBlack,
  isAlphaChannel,
  isSheetsOnV1Ready,
}: SheetEngineInputs): EngineChoice {
  if (!isSheetsOnV1Ready) {
    return { engine: 'v0', reason: 'sheet' }
  }
  if (honoursOverride({ isDevOrBlack, isAlphaChannel }) && isEngine(storedOverride)) {
    return { engine: storedOverride, reason: 'override' }
  }
  return { engine: flagEngine(isSheetsRealtimeSdkEnabled), reason: 'flag' }
}

// Apart from `picked`, so the debug menu, Sentry and the metrics' `engine` label stay as they are on /sheet (R-663)
let pickedSheet: EngineChoice | undefined

/** Only for tests: a new page load */
export function resetPickedSheetEngineForTests() {
  pickedSheet = undefined
}

/** As `useEngine` for a text document; picks at once while v1 doesn't open sheets, so /sheet renders as before */
export function useSheetEngine(): EngineChoice | undefined {
  const isSheetsRealtimeSdkEnabled = useIsSheetsRealtimeSdkEnabled()
  const { flagsReady, flagsError } = useFlagsStatus()

  if (!pickedSheet && (flagsReady || flagsError || !isSheetsOnV1Ready)) {
    pickedSheet = chooseSheetEngine({
      storedOverride: readStoredOverride(SHEETS_ENGINE_STORAGE_KEY),
      isSheetsRealtimeSdkEnabled,
      ...readOverrideGate(),
      isSheetsOnV1Ready,
    })
  }
  return pickedSheet
}

/** The debug menu's Engine setting: `default` follows `DocsRealtimeSdkEnabled`, an engine is the browser's override */
export type EngineSetting = 'default' | Engine

/** The browser's Engine setting, as stored: `default` when it stores no engine */
export function readEngineSetting(): EngineSetting {
  const stored = readStoredOverride()
  return isEngine(stored) ? stored : 'default'
}

/**
 * Stores the browser's Engine setting, for every later load where the override is honoured, then reloads the page, so
 * the open document opens on it. The URL stays as it is, a public link's `#` password included. False, with nothing
 * stored or reloaded, when the browser's storage refuses it.
 */
export function changeEngineSetting(setting: EngineSetting): boolean {
  try {
    if (setting === 'default') {
      localStorage.removeItem(ENGINE_STORAGE_KEY)
    } else {
      localStorage.setItem(ENGINE_STORAGE_KEY, setting)
    }
  } catch {
    return false
  }
  window.location.reload()
  return true
}

let tagged: Engine | undefined

const taggedListeners = new Set<() => void>()

/**
 * The load's engine for the `engine` label of metrics both engines send, given to the signed-in app's Application for
 * its heartbeat: undefined until the load picks one, as on the homepage and in a spreadsheet, which are v0's.
 */
export const engineForMetrics = {
  getPicked: (): Engine | undefined => tagged,
  subscribe: (listener: () => void) => {
    taggedListeners.add(listener)
    return () => {
      taggedListeners.delete(listener)
    }
  },
}

/** Tags Sentry's events with the load's engine, and traces the pick once; a fallback's load reports the fallback */
function tagEngine({ engine, reason }: EngineChoice) {
  if (tagged === engine) {
    return
  }
  tagged = engine
  setSentryTags({ engine })
  taggedListeners.forEach((listener) => listener())
  void OpenTracer.trace('boot_engine_picked', { engine, reason })
  if (reason === 'fallback') {
    reportPinnedFallbackOnce()
  }
}
