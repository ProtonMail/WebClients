import { SentryRealtimeInitiatives, captureInitiativeMessage } from '@proton/shared/lib/helpers/sentry'

/**
 * A v1 (doc2) crash falls back to v0 (legacy): the browser pins v0 for every text document, reloads, and reports it,
 * so a user whose document crashes on v1 keeps working while the rollout goes on (`doc2-engine-fallback.md`, in the
 * realtime repo's `packages/realtime-sdk/documentation/specs/`).
 */

/** What crashed v1: a Loader failure, a session stop, or an error rendering doc2's page */
export type FallbackCause =
  | 'editorFailed'
  | 'unreadableUpdate'
  | 'clientFailed'
  | 'encryptionFailed'
  | 'clientRejected'
  | 'internalError'
  | 'renderError'

/** Before the Reveal Point, or after it */
export type FallbackPhase = 'boot' | 'live'

export type FallbackVisibility = 'private' | 'public'

/**
 * How the Loader's frame step gave up on the editor frame, for an `editorFailed` fallback (R-647): which of its two
 * limits fired, how long after the frame's latest `load`, and whether the page was hidden at any point of the wait,
 * where the browser throttles timers. Tells a frame that loaded and never answered from a slow network, and shows
 * whether background tabs fall back more.
 */
export type FallbackFrameWait = {
  /** `loaded`: the frame loaded and stayed silent (`EDITOR_FRAME_LOADED_READY_TIMEOUT_MS`); `cap`: the step's cap */
  rule: 'loaded' | 'cap'
  /** From the frame's latest `load` to the failure; absent when it never loaded */
  sinceLoadMs?: number
  hidden: boolean
}

export type FallbackCrash = {
  cause: FallbackCause
  phase: FallbackPhase
  visibility: FallbackVisibility
  /** Only for an `editorFailed` of the frame step */
  frameWait?: FallbackFrameWait
}

/** The browser's pin, in localStorage under `FALLBACK_STORAGE_KEY`. Never a document id. */
export type FallbackPin = FallbackCrash & {
  /** When v1 fell back, epoch ms */
  at: number
  /** The app version v1 crashed on: another one tries v1 again */
  appVersion: string
  /** Sent to Sentry already */
  reported: boolean
}

export const FALLBACK_STORAGE_KEY = 'docs-engine-fallback'

/** v0 stays pinned at most this long, whatever the app version */
const PIN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

/** At most one automatic fallback in this long, so a crash that v0 doesn't heal can't reload in a loop */
const FALLBACK_GUARD_MS = 24 * 60 * 60 * 1000

const CAUSES: ReadonlySet<string> = new Set<FallbackCause>([
  'editorFailed',
  'unreadableUpdate',
  'clientFailed',
  'encryptionFailed',
  'clientRejected',
  'internalError',
  'renderError',
])

/**
 * A failed load of a code chunk: webpack's `ChunkLoadError` (JS), mini-css-extract's `CSS_CHUNK_LOAD_FAILED`, or a
 * native dynamic import (Vite in dev). It's the network or the CDN, not v1, so it never counts as a crash (F1).
 */
function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false
  }
  if (error.name === 'ChunkLoadError' || (error as { code?: unknown }).code === 'CSS_CHUNK_LOAD_FAILED') {
    return true
  }
  return /Loading (CSS )?chunk .* failed|dynamically imported module|Importing a module script failed/i.test(
    error.message,
  )
}

/**
 * Whether an error rendering doc2's page is a v1 crash: not when a chunk failed to load, nor while the browser is
 * offline, where the network more likely broke it, and a reload would fail anyway.
 */
export function isRenderErrorACrash(error: unknown): boolean {
  return !isChunkLoadError(error) && navigator.onLine !== false
}

/** The stored pin, if it reads as one; expired or not */
export function readFallbackPin(): FallbackPin | undefined {
  let raw: string | null
  try {
    raw = localStorage.getItem(FALLBACK_STORAGE_KEY)
  } catch {
    return undefined
  }
  if (!raw) {
    return undefined
  }
  try {
    const pin = JSON.parse(raw) as Partial<FallbackPin> | null
    if (
      typeof pin?.at !== 'number' ||
      typeof pin.appVersion !== 'string' ||
      !CAUSES.has(pin.cause ?? '') ||
      (pin.phase !== 'boot' && pin.phase !== 'live') ||
      (pin.visibility !== 'private' && pin.visibility !== 'public')
    ) {
      return undefined
    }
    const { frameWait, ...rest } = pin as FallbackPin
    return {
      ...rest,
      reported: pin.reported === true,
      // A frame wait that doesn't read as one is left out: the pin still holds
      ...(isFrameWait(frameWait) && { frameWait }),
    }
  } catch {
    return undefined
  }
}

function isFrameWait(value: unknown): value is FallbackFrameWait {
  const wait = value as Partial<FallbackFrameWait> | null | undefined
  return (
    (wait?.rule === 'loaded' || wait?.rule === 'cap') &&
    typeof wait.hidden === 'boolean' &&
    (wait.sinceLoadMs === undefined || typeof wait.sinceLoadMs === 'number')
  )
}

/** Whether `pin` still keeps this load on v0: the same app version, and younger than `PIN_MAX_AGE_MS` */
export function isPinActive(pin: FallbackPin | undefined, { now, appVersion }: { now: number; appVersion: string }) {
  return !!pin && pin.appVersion === appVersion && now - pin.at >= 0 && now - pin.at < PIN_MAX_AGE_MS
}

/** Whether the loop guard lets v1 fall back now: no fallback in the last `FALLBACK_GUARD_MS`, whatever the version */
export function isFallbackAllowedByGuard(pin: FallbackPin | undefined, now: number) {
  return !pin || now - pin.at < 0 || now - pin.at >= FALLBACK_GUARD_MS
}

/** Stores the pin; false when the browser won't keep it, so nothing must reload */
export function writeFallbackPin(pin: FallbackPin): boolean {
  try {
    localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(pin))
    return localStorage.getItem(FALLBACK_STORAGE_KEY) !== null
  } catch {
    return false
  }
}

/**
 * Tells Sentry that v1 fell back, through the path doc2's session stops take (`useSessionTelemetry`): one issue per
 * cause, only enums, no id and no content. `engine` is the one that crashed, v1, over the load's own tag. A frame step's
 * failure adds its wait: the rule and the page's visibility as tags, to search by, and the time since `load` as extra.
 */
export function reportFallback({ cause, phase, visibility, frameWait }: FallbackCrash) {
  captureInitiativeMessage(SentryRealtimeInitiatives.SDK_SWITCH, 'Document fell back to v0', {
    level: 'error',
    tags: {
      feature: 'Doc2Fallback',
      engine: 'v1',
      cause,
      phase,
      visibility,
      ...(frameWait && { frameRule: frameWait.rule, frameHidden: frameWait.hidden ? 'yes' : 'no' }),
    },
    ...(frameWait?.sinceLoadMs !== undefined && { extra: { frameSinceLoadMs: frameWait.sinceLoadMs } }),
    fingerprint: ['doc2-fallback', cause],
  })
}

/**
 * Reports the pin's fallback once, from the v0 load it picked: sent from the reloaded page, the reload can't cut the
 * request, and the event says the fallback reached v0.
 */
export function reportPinnedFallbackOnce() {
  const pin = readFallbackPin()
  if (!pin || pin.reported) {
    return
  }
  // Marked first: a second load racing this one must not report it again
  if (!writeFallbackPin({ ...pin, reported: true })) {
    return
  }
  reportFallback(pin)
}
