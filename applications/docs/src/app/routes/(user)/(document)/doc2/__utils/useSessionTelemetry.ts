import { useEffect } from 'react'

import metrics from '@proton/metrics/metricsInstance'
import { captureInitiativeMessage, SentryRealtimeInitiatives } from '@proton/shared/lib/helpers/sentry'
import noop from '@proton/utils/noop'
import type { RecoveryCondition, SessionEvents, SessionSnapshot, SessionStatus } from '@proton-docs/realtime-sdk'

import type { DocumentSession, LoaderStatus } from './loadDocument'
import { isAutoRetried, wasRetriedByDoc2 } from './useAutoRetry'

export type SessionVisibility = 'private' | 'public'

/** Stops a person causes or expects, not bugs */
const EXPECTED_STOPS: ReadonlySet<RecoveryCondition> = new Set<RecoveryCondition>([
  'clientOutdated',
  'permissionsChanged',
  'linkRevoked',
  'idleEvicted',
])

/**
 * Stops that mean a bug in the app or the SDK, not the network or the server: the realtime client reports them to the
 * SDK's own Sentry project, with its diagnostics (`createSdkReporter`), so they aren't also reported here
 */
const SDK_REPORTED_STOPS: ReadonlySet<RecoveryCondition> = new Set<RecoveryCondition>([
  'internalError',
  'encryptionFailed',
  'clientRejected',
])

/**
 * The conditions the `docs_realtime_sdk_*` metrics' schemas list: the API refuses a batch with any other. `internalError`
 * came after them and isn't counted until they list it; the SDK reports it to its own Sentry project
 * (`SDK_REPORTED_STOPS`).
 */
type CountedCondition = Exclude<RecoveryCondition, 'internalError'>
const isCounted = (condition: RecoveryCondition): condition is CountedCondition => condition !== 'internalError'

/** The editing lock reasons counted here: `noBaseState` and `stopped` are the Loader's and the stops' to count */
const BLOCKED_REASONS = new Set(['sizeLocked', 'incompleteBaseState'] as const)
type BlockedReason = typeof BLOCKED_REASONS extends Set<infer Reason> ? Reason : never

/**
 * The last snapshot counted per session, so a remount (React's strict mode, a viewer that renders the hook again)
 * compares with it rather than counting the session's state again
 */
const lastCounted = new WeakMap<DocumentSession, SessionSnapshot>()

/**
 * Follows the session for telemetry (`documentation/specs/doc2-observability.md` in realtime):
 * - counts each change into a lost connection, a stop, degraded or failed delivery and a lock, and each refusal and
 *   unreadable update, in the `docs_realtime_sdk_*` metrics;
 * - reports the session's unexpected stops to Sentry, as warnings, except those the SDK reports itself
 *   (`SDK_REPORTED_STOPS`): once per condition for the session's life, with a fingerprint per condition so each is one
 *   Sentry issue, tagged with whether doc2 retries such a stop by itself (`useAutoRetry`), and with the RTS close code or
 *   Docs API error code the session stopped on, when it has one. When the session gets back to `connected` after a
 *   reported stop, a "Document session recovered" event says so for each condition, once too, at info level with its
 *   own fingerprint, tagged with whether doc2's own retry or another (the user's Try again, a follow-up) brought it
 *   back: so that a condition's stops and recoveries can be counted apart.
 *
 * Only enums and codes go with either, no id and no content: no personal data reaches Sentry or the metrics. Sentry tells v1's
 * events from v0's by the load's `engine` tag (`~/utils/engine`). Metrics are sent in batches, so the page sends what
 * it holds when it is hidden, as before a fallback's reload or a closed tab.
 */
export function useSessionTelemetry(session: DocumentSession | undefined, visibility: SessionVisibility): void {
  useEffect(() => {
    // A keepalive request, so it outlives the page; a failed one is dropped. Mobile browsers may close a hidden tab
    // without a pagehide, so hiding sends too
    const flush = () => {
      metrics.processAllRequests().catch(noop)
    }
    const flushWhenHidden = () => {
      if (document.visibilityState === 'hidden') {
        flush()
      }
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', flushWhenHidden)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', flushWhenHidden)
    }
  }, [])

  useEffect(() => {
    if (!session) {
      return
    }

    const reported = new Set<RecoveryCondition>()
    const unrecovered = new Set<RecoveryCondition>()
    let lastStop: SessionStatus | undefined
    const tags = (condition: RecoveryCondition) => ({ feature: 'Doc2Session', condition, visibility })

    const reportStop = (stop: Extract<SessionStatus, { name: 'stopped' }>) => {
      if (
        EXPECTED_STOPS.has(stop.condition) ||
        SDK_REPORTED_STOPS.has(stop.condition) ||
        reported.has(stop.condition)
      ) {
        return
      }
      reported.add(stop.condition)
      unrecovered.add(stop.condition)
      const { closeCode, apiCode } = session.getDiagnostics().stoppedOn ?? {}
      captureInitiativeMessage(SentryRealtimeInitiatives.SDK_SWITCH, 'Document session stopped', {
        level: 'warning',
        tags: {
          ...tags(stop.condition),
          retryable: String(stop.retryable),
          autoRetry: String(isAutoRetried(stop)),
          ...(closeCode === undefined ? {} : { closeCode: String(closeCode) }),
          ...(apiCode === undefined ? {} : { apiCode: String(apiCode) }),
        },
        fingerprint: ['doc2-session-stopped', stop.condition],
      })
    }

    const reportRecovery = () => {
      const retriedBy = lastStop && wasRetriedByDoc2(lastStop) ? 'doc2' : 'other'
      unrecovered.forEach((condition) =>
        captureInitiativeMessage(SentryRealtimeInitiatives.SDK_SWITCH, 'Document session recovered', {
          level: 'info',
          tags: { ...tags(condition), retriedBy },
          fingerprint: ['doc2-session-recovered', condition],
        }),
      )
      unrecovered.clear()
    }

    const onChange = (snapshot: SessionSnapshot) => {
      countChanges(lastCounted.get(session), snapshot, visibility)
      lastCounted.set(session, snapshot)
      const { status } = snapshot
      if (status.name === 'stopped') {
        lastStop = status
        reportStop(status)
      } else if (status.name === 'connected') {
        reportRecovery()
      }
    }

    const unsubscribe = [
      session.subscribe(onChange),
      session.on('refusal', ({ reason }) =>
        metrics.docs_realtime_sdk_refusals_total.increment({ reason: snakeCase(reason), visibility }),
      ),
      session.on('updateUnreadable', ({ origin }) => countUnreadableUpdate(origin, visibility)),
    ]
    onChange(session.getSnapshot())
    return () => unsubscribe.forEach((stop) => stop())
  }, [session, visibility])
}

/**
 * Counts an update the SDK couldn't read. The Loader counts those of the first bootstrap, before this hook has the
 * session; this hook counts the rest.
 */
export function countUnreadableUpdate(
  origin: SessionEvents['updateUnreadable']['origin'],
  visibility: SessionVisibility,
) {
  metrics.docs_realtime_sdk_unreadable_updates_total.increment({ origin: snakeCase(origin), visibility })
}

/**
 * Counts what changed from `previous` to `next`: a value it keeps counts nothing; without `previous`, all of it.
 *
 * A lost connection also says whether the page was hidden at that moment. The SDK reconnects in a background tab (until
 * doc2 pauses it, `usePauseWhileAway`), where v0 waits for the tab to be visible: so v1 can count a loss for each drop
 * of a tab left in the background or a device asleep, and the label tells those from the ones someone working sees. A
 * device that wakes with the tab in front counts as visible.
 */
function countChanges(previous: SessionSnapshot | undefined, next: SessionSnapshot, visibility: SessionVisibility) {
  const { status, delivery, editing } = next
  if (status.name === 'reconnecting' && previous?.status.name !== 'reconnecting' && isCounted(status.condition)) {
    metrics.docs_realtime_sdk_connection_losses_total.increment({
      condition: snakeCase(status.condition),
      visibility,
      hidden: document.visibilityState === 'hidden' ? 'true' : 'false',
    })
  }
  if (status.name === 'stopped' && previous?.status.name !== 'stopped' && isCounted(status.condition)) {
    metrics.docs_realtime_sdk_session_stops_total.increment({
      condition: snakeCase(status.condition),
      retryable: status.retryable ? 'true' : 'false',
      visibility,
    })
  }
  if ((delivery === 'degraded' || delivery === 'failed') && previous?.delivery !== delivery) {
    metrics.docs_realtime_sdk_delivery_total.increment({ state: delivery, visibility })
  }
  const blocked = blockedReason(editing)
  if (blocked && blockedReason(previous?.editing) !== blocked) {
    metrics.docs_realtime_sdk_editing_blocked_total.increment({ reason: snakeCase(blocked), visibility })
  }
}

function blockedReason(editing: SessionSnapshot['editing'] | undefined): BlockedReason | undefined {
  if (!editing || editing.allowed) {
    return undefined
  }
  return BLOCKED_REASONS.has(editing.reason as BlockedReason) ? (editing.reason as BlockedReason) : undefined
}

/**
 * Counts a Loader run's result in `docs_realtime_sdk_loads_total`, once, at its first `revealed`, `stopped` or
 * `failed`. A run that goes to `/sheet`, the trash or a redirect counts nothing. Returns what to call with each status.
 */
export function countLoadResult(visibility: SessionVisibility): (status: LoaderStatus) => void {
  let counted = false
  return (status) => {
    const result = loadResult(status)
    if (counted || !result) {
      return
    }
    counted = true
    metrics.docs_realtime_sdk_loads_total.increment({ result, visibility })
  }
}

function loadResult(status: LoaderStatus) {
  switch (status.name) {
    case 'revealed':
    case 'stopped':
      return status.name
    case 'failed':
      return status.reason === 'spreadsheet' ? undefined : snakeCase(status.reason)
    default:
      return undefined
  }
}

/** `staleBaseCommit` as `stale_base_commit`, the registry's casing for label values */
type SnakeCase<S extends string> = S extends `${infer Head}${infer Tail}`
  ? `${Head extends Lowercase<Head> ? Head : `_${Lowercase<Head>}`}${SnakeCase<Tail>}`
  : S

/**
 * The SDK's value in the registry's casing. Typed, so a value the SDK adds that a metric's schema lacks fails the build,
 * and needs a new version of the schema
 */
export function snakeCase<S extends string>(value: S): SnakeCase<S> {
  return value.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`) as SnakeCase<S>
}
