import { useEffect } from 'react'

import { captureInitiativeMessage, SentryRealtimeInitiatives } from '@proton/shared/lib/helpers/sentry'
import type { RecoveryCondition } from '@proton-docs/realtime-sdk'

import type { DocumentSession } from './loadDocument'

export type SessionVisibility = 'private' | 'public'

/** Stops a person causes or expects, not bugs */
const EXPECTED_STOPS: ReadonlySet<RecoveryCondition> = new Set<RecoveryCondition>([
  'clientOutdated',
  'permissionsChanged',
  'linkRevoked',
  'idleEvicted',
])

/** Stops that mean a bug in the app or the SDK, not the network or the server */
const ERROR_STOPS: ReadonlySet<RecoveryCondition> = new Set<RecoveryCondition>(['encryptionFailed', 'clientRejected'])

/**
 * Reports the session's unexpected stops to Sentry, once per condition for the session's life, with a fingerprint per
 * condition so each is one Sentry issue. Only enums go with it, no id and no content: no personal data reaches Sentry.
 */
export function useSessionTelemetry(session: DocumentSession | undefined, visibility: SessionVisibility): void {
  useEffect(() => {
    if (!session) {
      return
    }

    const reported = new Set<RecoveryCondition>()
    const reportStop = () => {
      const { status } = session.getSnapshot()
      if (status.name !== 'stopped' || EXPECTED_STOPS.has(status.condition) || reported.has(status.condition)) {
        return
      }
      reported.add(status.condition)
      captureInitiativeMessage(SentryRealtimeInitiatives.SDK_SWITCH, 'Document session stopped', {
        level: ERROR_STOPS.has(status.condition) ? 'error' : 'warning',
        tags: {
          feature: 'Doc2Session',
          route: 'doc2',
          condition: status.condition,
          retryable: String(status.retryable),
          visibility,
        },
        fingerprint: ['doc2-session-stopped', status.condition],
      })
    }

    const unsubscribe = session.subscribe(reportStop)
    reportStop()
    return unsubscribe
  }, [session, visibility])
}
