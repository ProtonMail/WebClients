import { useEffect } from 'react'

import { captureInitiativeMessage, SentryRealtimeInitiatives } from '@proton/shared/lib/helpers/sentry'
import type { RecoveryCondition, SessionStatus } from '@proton-docs/realtime-sdk'

import type { DocumentSession } from './loadDocument'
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
 * Reports the session's unexpected stops to Sentry, as warnings, except those the SDK reports itself
 * (`SDK_REPORTED_STOPS`): once per condition for the session's life, with a fingerprint per
 * condition so each is one Sentry issue, tagged with whether doc2 retries such a stop by itself (`useAutoRetry`). When
 * the session gets back to `connected` after a reported stop, a "Document session recovered" event says so for each
 * condition, once too, at info level with its own fingerprint, tagged with whether doc2's own retry or another (the
 * user's Try again, a follow-up) brought it back: so that a condition's stops and recoveries can be counted apart. Only
 * enums go with them, no id and no content: no personal data reaches Sentry.
 */
export function useSessionTelemetry(session: DocumentSession | undefined, visibility: SessionVisibility): void {
  useEffect(() => {
    if (!session) {
      return
    }

    const reported = new Set<RecoveryCondition>()
    const unrecovered = new Set<RecoveryCondition>()
    let lastStop: SessionStatus | undefined
    const tags = (condition: RecoveryCondition) => ({ feature: 'Doc2Session', route: 'doc2', condition, visibility })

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
      captureInitiativeMessage(SentryRealtimeInitiatives.SDK_SWITCH, 'Document session stopped', {
        level: 'warning',
        tags: {
          ...tags(stop.condition),
          retryable: String(stop.retryable),
          autoRetry: String(isAutoRetried(stop)),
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

    const report = () => {
      const { status } = session.getSnapshot()
      if (status.name === 'stopped') {
        lastStop = status
        reportStop(status)
      } else if (status.name === 'connected') {
        reportRecovery()
      }
    }

    const unsubscribe = session.subscribe(report)
    report()
    return unsubscribe
  }, [session, visibility])
}
