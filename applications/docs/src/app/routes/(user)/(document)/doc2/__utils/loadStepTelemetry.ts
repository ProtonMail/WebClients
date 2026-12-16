import {
  SentryRealtimeInitiatives,
  addSentryBreadcrumb,
  captureInitiativeMessage,
} from '@proton/shared/lib/helpers/sentry'

import type { DocumentRole } from './getDocumentRole'
import type { LoaderStep } from './loadDocument'
import { bucketForUpdateCount } from './reportLoadTime'

/**
 * A load that takes longer than this from its first step to the Reveal Point is reported to Sentry with its steps: the
 * load-time dashboards count a load over 5 s as slow. Every load the histogram counts as slow reaches it, since the
 * histogram ends at the bootstrap step, before the Reveal Point.
 */
export const SLOW_LOAD_MS = 5_000

export type StepDurations = Partial<Record<LoaderStep, number>>

/** What a revealed load reports when it was slow: only enums, counts and durations, no id and no content */
export type RevealedLoad = {
  totalMs: number
  steps: StepDurations
  visibility: 'private' | 'public'
  role: DocumentRole
  /** The base state's number of updates, and their size in bytes */
  updates: number
  baseStateBytes: number
  /** Whether the page was hidden at any time during the load, where the browser throttles its timers */
  hidden: boolean
  /**
   * Whether the session stopped between the bootstrap and the Reveal Point, so that the load waited for a retry. The
   * SDK's own retries within the bootstrap step don't count: only the bootstrap step's duration shows them.
   */
  stopped: boolean
}

/**
 * A Sentry breadcrumb for each step, so any Sentry event from the page says how its load went: Sentry records no console
 * breadcrumbs, so the step's log line alone doesn't reach it
 */
export function addLoadStepBreadcrumb(step: LoaderStep, durationMs: number | undefined, failed: boolean): void {
  addSentryBreadcrumb({
    category: 'doc2.load',
    level: failed ? 'error' : 'info',
    message: failed ? 'Document load step failed' : 'Document load step done',
    data: { step, ...(durationMs !== undefined && { durationMs: Math.round(durationMs) }) },
  })
}

/**
 * Reports a slow load to Sentry as one info event with every step's duration, so a slow load shows even without an
 * error. One Sentry issue for every slow load, whatever its slowest step: a tag names that step, so the issue's tag
 * breakdown shows where slow loads spend their time.
 */
export function reportSlowLoad(load: RevealedLoad): void {
  if (load.totalMs <= SLOW_LOAD_MS) {
    return
  }
  const slowest = slowestStep(load.steps) ?? 'none'
  captureInitiativeMessage(SentryRealtimeInitiatives.SDK_SWITCH, 'Document load was slow', {
    level: 'info',
    tags: {
      feature: 'Doc2Load',
      slowestStep: slowest,
      visibility: load.visibility,
      role: load.role,
      updates: bucketForUpdateCount(load.updates),
      hidden: String(load.hidden),
      stopped: String(load.stopped),
    },
    extra: {
      totalMs: Math.round(load.totalMs),
      stepsMs: roundDurations(load.steps),
      updates: load.updates,
      baseStateBytes: load.baseStateBytes,
    },
    fingerprint: ['doc2-load-slow'],
  })
}

export function slowestStep(steps: StepDurations): LoaderStep | undefined {
  let slowest: LoaderStep | undefined
  for (const [step, durationMs] of Object.entries(steps) as [LoaderStep, number][]) {
    if (slowest === undefined || durationMs > steps[slowest]!) {
      slowest = step
    }
  }
  return slowest
}

function roundDurations(steps: StepDurations): StepDurations {
  return Object.fromEntries(Object.entries(steps).map(([step, durationMs]) => [step, Math.round(durationMs)]))
}
