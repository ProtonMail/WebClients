import { useEffect, useRef, useState } from 'react'

import type { RecoveryCondition } from '@proton-docs/realtime-sdk'
import { c } from 'ttag'

import { getPickedEngine } from '~/utils/engine'
import { useEvent } from '~/utils/misc'
import {
  type FallbackCause,
  type FallbackCrash,
  type FallbackFrameWait,
  type FallbackPhase,
  type FallbackVisibility,
  isFallbackAllowedByGuard,
  readFallbackPin,
  reportFallback,
  writeFallbackPin,
} from '~/utils/engineFallback'
import { type DocumentSession, commentsOf } from './documentSession'
import type { LoaderFailure, LoaderStatus } from './loadDocument'
import type { AlertProps } from './useStopFollowUps'

/** The Loader failures that are v1's own: its editor, its reading of the document, or its code */
const CRASH_FAILURES: ReadonlySet<LoaderFailure> = new Set<LoaderFailure>([
  'editorFailed',
  'unreadableUpdate',
  'clientFailed',
])

/** The session stops that mean a bug in the app or the SDK, which the SDK reports to its own project (`createSdkReporter`) */
const CRASH_STOPS: ReadonlySet<RecoveryCondition> = new Set<RecoveryCondition>([
  'encryptionFailed',
  'clientRejected',
  'internalError',
])

/** The page's own crash, whatever the Reveal Point: an error rendering doc2's page (`EngineFallbackBoundary`) */
let revealedInLoad = false

/** Whether this load revealed a document on v1, for a crash that can't tell itself */
export function getFallbackPhase(): FallbackPhase {
  return revealedInLoad ? 'live' : 'boot'
}

/** Only for tests: a new page load */
export function resetEngineFallbackForTests() {
  revealedInLoad = false
  fellBack = false
}

let fellBack = false

export type FallbackOutcome =
  /** The guard kept v1: the page shows what it shows today */
  | 'none'
  /** v0 is pinned and the page reloads on it */
  | 'reloading'
  /** v0 is pinned, but edits are unsent: the user reloads when they choose */
  | 'pinned'

/**
 * Falls back from v1 to v0, once per load, if the load may: its engine came from the flag, not the override (QA sees
 * the crash), the browser didn't fall back in the last day, and it keeps the pin. Pins v0 for every text document in
 * the browser, then reloads, unless `hasUnsentEdits`, which a reload would lose: the fallback is then reported at once,
 * and the user reloads.
 */
export function fallBackToV0(
  crash: FallbackCrash,
  {
    hasUnsentEdits = false,
    now = Date.now(),
    appVersion,
  }: { hasUnsentEdits?: boolean; now?: number; appVersion: string },
): FallbackOutcome {
  const picked = getPickedEngine()
  if (fellBack || picked?.engine !== 'v1' || picked.reason !== 'flag') {
    return 'none'
  }
  if (!isFallbackAllowedByGuard(readFallbackPin(), now)) {
    return 'none'
  }
  if (!writeFallbackPin({ ...crash, at: now, appVersion, reported: hasUnsentEdits })) {
    return 'none'
  }
  fellBack = true
  if (hasUnsentEdits) {
    reportFallback(crash)
    return 'pinned'
  }
  reloadPage()
  return 'reloading'
}

export const pageReload = { reload: () => window.location.reload() }

function reloadPage() {
  pageReload.reload()
}

/** Edits the server hasn't acknowledged, or comment changes waiting: a reload loses them (ADR-0010, ADR-0021) */
function hasUnsentEdits(session: DocumentSession | undefined): boolean {
  if (!session) {
    return false
  }
  const waitingComments = commentsOf(session)?.getSnapshot().waitingChanges ?? 0
  return session.getSnapshot().delivery !== 'synced' || waitingComments > 0
}

/**
 * Watches a v1 load for a crash (`doc2-engine-fallback.md` F1): a Loader failure of v1's own, or a session stop that
 * means a bug, before or after the Reveal Point. Falls back to v0 at the first (`fallBackToV0`). True once the page is
 * reloading, for the viewer to show its boot screen rather than the error page in the meantime. With unsent edits, an
 * alert says to reload, except after `encryptionFailed`, whose own alert says so already (`useStopFollowUps`).
 */
export function useEngineFallback({
  status,
  visibility,
  appVersion,
  showAlert,
}: {
  status: LoaderStatus
  visibility: FallbackVisibility
  appVersion: string
  showAlert: (props: AlertProps) => void
}): boolean {
  const [reloading, setReloading] = useState(false)
  const revealedRef = useRef(false)
  if (status.name === 'revealed') {
    revealedRef.current = true
    revealedInLoad = true
  }
  const session = 'session' in status ? status.session : undefined
  const failure = status.name === 'failed' ? status.reason : undefined
  const frameWait = status.name === 'failed' ? status.frameWait : undefined

  const onCrash = useEvent(
    (cause: FallbackCause, crashedSession: DocumentSession | undefined, crashFrameWait?: FallbackFrameWait) => {
      const phase: FallbackPhase = revealedRef.current ? 'live' : 'boot'
      const outcome = fallBackToV0(
        { cause, phase, visibility, ...(crashFrameWait && { frameWait: crashFrameWait }) },
        { hasUnsentEdits: phase === 'live' && hasUnsentEdits(crashedSession), appVersion },
      )
      if (outcome === 'reloading') {
        setReloading(true)
      } else if (outcome === 'pinned' && cause !== 'encryptionFailed') {
        showAlert({
          title: c('Title').t`Something went wrong`,
          translatedMessage: c('Error')
            .t`This document ran into a problem, and your latest changes may not be saved. Please refresh the page to keep editing.`,
        })
      }
    },
  )

  useEffect(() => {
    if (failure && CRASH_FAILURES.has(failure)) {
      onCrash(failure as FallbackCause, session, frameWait)
    }
  }, [failure, session, frameWait, onCrash])

  useEffect(() => {
    if (!session) {
      return
    }
    const check = () => {
      const { status: sessionStatus } = session.getSnapshot()
      if (sessionStatus.name === 'stopped' && CRASH_STOPS.has(sessionStatus.condition)) {
        onCrash(sessionStatus.condition as FallbackCause, session)
      }
    }
    const unsubscribe = session.subscribe(check)
    check()
    return unsubscribe
  }, [session, onCrash])

  return reloading
}
