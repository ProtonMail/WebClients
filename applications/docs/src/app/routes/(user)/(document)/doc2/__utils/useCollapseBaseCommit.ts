import { useCallback, useEffect, useRef, useState } from 'react'

import type { LoggerInterface } from '@proton/docs-shared/logs'
import { type Session, SquashError, type SquashErrorReason } from '@proton-docs/realtime-sdk'

import { reloadPage } from './reloadPage'

/** How long a collapse waits for the session's edits to be delivered before it reloads anyway */
export const COLLAPSE_RELOAD_DELIVERY_TIMEOUT_MS = 30_000

/** Where the user asked to remove the older revisions: the size-limit modal reloads on `"unchanged"` too */
export type CollapseOrigin = 'sizeLimit' | 'history'

/** What a collapse that doesn't reload ended with: `failed` holds a `SquashError`'s reason, or none for any other error */
export type CollapseOutcome = { name: 'unchanged' } | { name: 'failed'; reason: SquashErrorReason | undefined }

export type CollapseBaseCommit = {
  /** From the call until it settles, and until the page goes once it reloads */
  collapsing: boolean
  /**
   * Delete older revisions (the realtime SDK's escape-size-locked spec, `/doc2`): holds the editor locked and runs
   * `session.collapseBaseCommit()`. On success it waits until every edit is delivered, or failed, for at most
   * COLLAPSE_RELOAD_DELIVERY_TIMEOUT_MS, then reloads, and never settles: the editor stays locked and the caller's
   * spinner spins until the page goes. From version history, `"unchanged"` resolves instead, with the lock released.
   * A rejection resolves `failed`, logged with its reason, with the lock released. A call while one runs does nothing.
   * Once the page's viewer has unmounted, it never reloads.
   */
  collapse: (origin: CollapseOrigin) => Promise<CollapseOutcome | undefined>
}

/**
 * One collapse per page at a time, shared by the size-limit modal and version history. `holdLock` is the Loader's
 * `holdCollapseLock`.
 */
export function useCollapseBaseCommit({
  session,
  holdLock,
  logger,
}: {
  session: Pick<Session, 'collapseBaseCommit' | 'getSnapshot' | 'subscribe'> | undefined
  holdLock: (held: boolean) => void
  logger: LoggerInterface
}): CollapseBaseCommit {
  const [collapsing, setCollapsing] = useState(false)
  const runningRef = useRef(false)
  // A collapse outlives a viewer the user leaves, as for another document: it must not reload the page they are on now
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const collapse = useCallback(
    async (origin: CollapseOrigin): Promise<CollapseOutcome | undefined> => {
      if (!session || runningRef.current) {
        return undefined
      }
      runningRef.current = true
      setCollapsing(true)
      holdLock(true)
      const release = () => {
        runningRef.current = false
        setCollapsing(false)
        holdLock(false)
      }

      let result: 'collapsed' | 'unchanged'
      try {
        result = await session.collapseBaseCommit()
      } catch (error) {
        release()
        // A SquashError is the SDK's answer, such as a peer holding the squash lock; anything else is a bug
        if (error instanceof SquashError) {
          logger.warn('Failed to remove older revisions', { reason: error.reason }, error)
          return { name: 'failed', reason: error.reason }
        }
        logger.error('Failed to remove older revisions', error as Error)
        return { name: 'failed', reason: undefined }
      }

      if (result === 'unchanged' && origin === 'history') {
        release()
        logger.info('Removing older revisions left the document unchanged')
        return { name: 'unchanged' }
      }
      logger.info('Removed older revisions, reloading once delivered', { result })
      const delivered = await whenDelivered(session, COLLAPSE_RELOAD_DELIVERY_TIMEOUT_MS)
      if (!mountedRef.current) {
        logger.info('Not reloading after removing older revisions: the document was left')
        return new Promise<never>(() => {})
      }
      if (!delivered) {
        logger.warn('Reloading after removing older revisions with edits still undelivered')
      }
      reloadPage()
      return new Promise<never>(() => {})
    },
    [session, holdLock, logger],
  )

  return { collapsing, collapse }
}

/**
 * Resolves true once the session's `delivery` reads `synced` or `failed`, when nothing is left to deliver, or false
 * after `timeoutMs`
 */
function whenDelivered(session: Pick<Session, 'getSnapshot' | 'subscribe'>, timeoutMs: number): Promise<boolean> {
  const isSettled = () => {
    const { delivery } = session.getSnapshot()
    return delivery === 'synced' || delivery === 'failed'
  }
  if (isSettled()) {
    return Promise.resolve(true)
  }
  return new Promise((resolve) => {
    const finish = (delivered: boolean) => {
      clearTimeout(timer)
      unsubscribe()
      resolve(delivered)
    }
    const timer = setTimeout(() => finish(false), timeoutMs)
    const unsubscribe = session.subscribe(() => {
      if (isSettled()) {
        finish(true)
      }
    })
  })
}
