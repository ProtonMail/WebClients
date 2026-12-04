import { useEffect, useState } from 'react'

import type { SessionStatus } from '@proton-docs/realtime-sdk'

import { useApplication } from '~/utils/application-context'
import type { DocumentSession } from './loadDocument'

const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'wheel', 'keydown'] as const

/**
 * After a second stop with no connection held since the first, the wait from the last retry, doc2's or the user's, before
 * doc2 retries again: doubling with each further stop, up to AUTO_RETRY_MAX_WAIT_MS. Each retry gives the SDK a fresh
 * 2-minute budget of its own attempts, so this only bounds the stops that come faster, and the retries of a user active
 * through a long outage.
 */
export const AUTO_RETRY_FIRST_WAIT_MS = 30_000
export const AUTO_RETRY_MAX_WAIT_MS = 10 * 60_000

type Trigger = 'online' | 'visible' | 'activity'
type Stop = Extract<SessionStatus, { name: 'stopped' }>

/**
 * Whether doc2 retries this stop by itself: every retryable stop but `infrastructureDegraded`. Those are the stops of
 * the SDK's reconnect budget (`transient`, `overloaded`, and the rest that back off under it), which a sleeping laptop
 * can use up, and `idleEvicted`. `overloaded` is RTS cutting this client for its own traffic, not the server shedding
 * load. `infrastructureDegraded` is the server shedding load, read-only or dropping every update, which the SDK stops at
 * once for so as not to add to it: it waits for the user's Try again.
 */
export function isAutoRetried(status: SessionStatus): boolean {
  return status.name === 'stopped' && status.retryable && status.condition !== 'infrastructureDegraded'
}

/** The stops doc2 has retried by itself, each SDK status object once, for telemetry to tell its recoveries apart */
const retriedStops = new WeakSet<SessionStatus>()

/** Whether this stop was left by doc2's own retry, rather than the user's Try again or another follow-up */
export function wasRetriedByDoc2(stop: SessionStatus): boolean {
  return retriedStops.has(stop)
}

/**
 * Retries `session` by itself when it stops for a condition `isAutoRetried` takes, once the user is likely back: the
 * browser coming online, the tab becoming visible, or the user's next pointer, wheel or key activity, as v0 reconnects on
 * `online` and on the tab becoming visible (docs-core `Realtime/WebsocketConnection.ts`). Returns whether it waits for
 * activity now, so that the caller covers the editor frame with an element of the page, which then gets that activity:
 * activity inside the frame reaches only the frame's own window.
 *
 * Bounded so it never loops:
 * - at most once per stop, and only while the session is still stopped for it, so a retry from elsewhere, such as the
 *   status bar's Try again, is not repeated. The SDK keeps the same status object until the status changes, which tells
 *   one stop from the next;
 * - never while offline or hidden, when it would fail again, and nothing waits for activity while offline, so the
 *   locked document can still be scrolled;
 * - the first stop since the session held a connection for AUTO_RETRY_FIRST_WAIT_MS is retried at once; each further
 *   one waits (AUTO_RETRY_FIRST_WAIT_MS).
 */
export function useAutoRetry(session: DocumentSession | undefined): boolean {
  const { logger } = useApplication()
  const [waiting, setWaiting] = useState(false)

  useEffect(() => {
    if (!session) {
      return
    }

    let disposed = false
    let listening = false
    /** The stop already retried, so that a snapshot change before the retry leaves it doesn't retry it again */
    let retriedStop: SessionStatus | undefined
    let lastStatus: SessionStatus | undefined
    let stopsSinceConnected = 0
    let lastRetryAt = 0
    let waitTimeout: ReturnType<typeof setTimeout> | undefined
    let heldTimeout: ReturnType<typeof setTimeout> | undefined

    const retryAllowedAt = () =>
      stopsSinceConnected <= 1
        ? 0
        : lastRetryAt + Math.min(AUTO_RETRY_FIRST_WAIT_MS * 2 ** (stopsSinceConnected - 2), AUTO_RETRY_MAX_WAIT_MS)

    /** The stop to retry, unless it was retried, the browser is offline or the wait after the last retry isn't over */
    const stopToRetry = (): Stop | undefined => {
      const { status } = session.getSnapshot()
      if (status.name !== 'stopped' || !isAutoRetried(status) || status === retriedStop) {
        return undefined
      }
      return navigator.onLine && Date.now() >= retryAllowedAt() ? status : undefined
    }

    const retry = (trigger: Trigger) => {
      const stop = stopToRetry()
      if (!stop || document.visibilityState !== 'visible') {
        return
      }
      retriedStop = stop
      retriedStops.add(stop)
      setListening(false)
      logger.info('Retrying the stopped document session by itself', { condition: stop.condition, trigger })
      session.retry().catch((error) => logger.warn('Failed to retry the stopped document session by itself', error))
    }
    const retryOnActivity = () => retry('activity')
    const retryWhenVisible = () => retry('visible')

    const setListening = (on: boolean) => {
      if (listening === on || disposed) {
        return
      }
      listening = on
      setWaiting(on)
      ACTIVITY_EVENTS.forEach((event) =>
        on
          ? window.addEventListener(event, retryOnActivity, { capture: true, passive: true })
          : window.removeEventListener(event, retryOnActivity, { capture: true }),
      )
    }

    // Counts the stops since the session last held a connection, and when it last left one, whoever retried it. A
    // connection that drops within AUTO_RETRY_FIRST_WAIT_MS doesn't count, so a stop that comes right after each
    // connect still waits longer each time.
    const trackStops = () => {
      const { status } = session.getSnapshot()
      if (status === lastStatus) {
        return
      }
      clearTimeout(heldTimeout)
      if (status.name === 'connected') {
        heldTimeout = setTimeout(() => {
          stopsSinceConnected = 0
        }, AUTO_RETRY_FIRST_WAIT_MS)
      } else if (status.name === 'stopped') {
        stopsSinceConnected += 1
      } else if (lastStatus?.name === 'stopped') {
        lastRetryAt = Date.now()
      }
      lastStatus = status
    }

    // Listens for activity while there is a stop to retry, or until the wait after the last retry is over
    const listenForActivity = () => {
      trackStops()
      clearTimeout(waitTimeout)
      const { status } = session.getSnapshot()
      const allowedAt = retryAllowedAt()
      if (isAutoRetried(status) && status !== retriedStop && Date.now() < allowedAt) {
        waitTimeout = setTimeout(listenForActivity, allowedAt - Date.now())
      }
      setListening(stopToRetry() !== undefined)
    }
    const retryOnOnline = () => {
      retry('online')
      listenForActivity()
    }

    const unsubscribe = session.subscribe(listenForActivity)
    window.addEventListener('online', retryOnOnline)
    window.addEventListener('offline', listenForActivity)
    document.addEventListener('visibilitychange', retryWhenVisible)
    listenForActivity()

    return () => {
      setListening(false)
      disposed = true
      clearTimeout(waitTimeout)
      clearTimeout(heldTimeout)
      unsubscribe()
      window.removeEventListener('online', retryOnOnline)
      window.removeEventListener('offline', listenForActivity)
      document.removeEventListener('visibilitychange', retryWhenVisible)
    }
  }, [logger, session])

  return waiting
}
