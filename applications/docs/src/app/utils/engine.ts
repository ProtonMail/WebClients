import { useFlagsStatus } from '@unleash/proxy-client-react'
import { useEffect } from 'react'

import { versionCookieAtLoad } from '@proton/account/earlyAccess/versionCookie'
import OpenTracer from '@proton/docs-shared/Tracer/Module'
import { isDevOrBlack } from '@proton/shared/lib/env'
import { setSentryTags } from '@proton/shared/lib/helpers/sentry'
import { useFlag } from '@proton/unleash/useFlag'

import config from '~/config'
import { isPinActive, readFallbackPin, reportPinnedFallbackOnce } from './engineFallback'

/**
 * The engine a page load opens a text document on: `v0` the legacy one (docs-core), `v1` doc2 (the realtime SDK). These
 * are the names people see, in Sentry, in traces and in the `?engine=` override, never "legacy" or "doc2".
 */
type Engine = 'v0' | 'v1'

/**
 * Why the load got its engine:
 * - `sheet`: a spreadsheet, which only v0 opens;
 * - `override`: `?engine=v0` or `?engine=v1`, or the browser's `docs-engine` (`ENGINE_STORAGE_KEY`), honoured only in
 *   dev, on black and on the alpha release channel;
 * - `fallback`: v1 crashed in this browser, which pinned v0 (`engineFallback.ts`);
 * - `flag`: `DocsRealtimeSdkEnabled`, on for v1, off (or failed) for v0.
 */
export type EngineChoice = { engine: Engine; reason: 'sheet' | 'override' | 'fallback' | 'flag' }

export const ENGINE_PARAM = 'engine'

/**
 * The browser's own override, `v0` or `v1` in localStorage, for every load in that browser where `?engine=` is honoured:
 * the Docs e2e suite sets `v0`, so its tests, which open documents from the homepage, Drive and public links too, run on
 * legacy whatever the flag says. `?engine=` wins over it.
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
  if (isDevOrBlack || isAlphaChannel) {
    for (const override of [params.get(ENGINE_PARAM), storedOverride]) {
      if (override === 'v0' || override === 'v1') {
        return { engine: override, reason: 'override' }
      }
    }
  }
  // After the override, so QA still reaches v1 in a browser that fell back
  if (isFallbackPinned) {
    return { engine: 'v0', reason: 'fallback' }
  }
  return { engine: isRealtimeSdkEnabled ? 'v1' : 'v0', reason: 'flag' }
}

// Per page load: once picked, the engine stays, whatever the flags do later, and across the app's own navigations,
// which may remount the page that picked it.
let picked: EngineChoice | undefined

/** The load's engine, once picked */
export function getPickedEngine(): EngineChoice | undefined {
  return picked
}

/** Only for tests: a new page load */
export function resetPickedEngineForTests() {
  picked = undefined
  tagged = undefined
}

function pickEngine(choice: EngineChoice): EngineChoice {
  picked ??= choice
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
      ? pickEngine(
          chooseEngine({
            search,
            storedOverride: readStoredOverride(),
            isRealtimeSdkEnabled,
            isDevOrBlack: isDevOrBlack(),
            isAlphaChannel: versionCookieAtLoad === 'alpha',
            isFallbackPinned: isPinActive(readFallbackPin(), { now: Date.now(), appVersion: config.APP_VERSION }),
          }),
        )
      : undefined)

  useEffect(() => {
    if (choice) {
      tagEngine(choice)
    }
  }, [choice])

  return choice
}

function readStoredOverride(): string | null {
  try {
    return localStorage.getItem(ENGINE_STORAGE_KEY)
  } catch {
    return null
  }
}

let tagged: Engine | undefined

/** Tags Sentry's events with the load's engine, and traces the pick once; a fallback's load reports the fallback */
function tagEngine({ engine, reason }: EngineChoice) {
  if (tagged === engine) {
    return
  }
  tagged = engine
  setSentryTags({ engine })
  void OpenTracer.trace('boot_engine_picked', { engine, reason })
  if (reason === 'fallback') {
    reportPinnedFallbackOnce()
  }
}
