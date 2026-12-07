import { useCallback, useEffect, useReducer, useState } from 'react'

import { type FrameLoads, type LockHold, type LoaderDeps, type LoaderStatus, loadDocument } from './loadDocument'
import { DocsLoadMark, markDocsLoad } from './loadMarks'
import { countLoadResult } from './useSessionTelemetry'

const nextStatus = (_previous: LoaderStatus, next: LoaderStatus) => next

/** The editor frame, as a promise its `onFrameReady` resolves */
export function createFramePromise() {
  let resolve: (frame: HTMLIFrameElement) => void = () => {}
  const promise = new Promise<HTMLIFrameElement>((resolveFrame) => (resolve = resolveFrame))
  return { promise, resolve }
}

export function createLockHold(): LockHold & { set: (held: boolean) => void } {
  let held = false
  const listeners = new Set<() => void>()
  return {
    held: () => held,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set: (next) => {
      if (next !== held) {
        held = next
        listeners.forEach((listener) => listener())
      }
    },
  }
}

export function createFrameLoads(): FrameLoads & { loaded: () => void } {
  let latestAt: number | undefined
  const listeners = new Set<() => void>()
  return {
    latestAt: () => latestAt,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    loaded: () => {
      latestAt = performance.now()
      listeners.forEach((listener) => listener())
    },
  }
}

/**
 * Runs `loadDocument` once per mount, aborted on unmount, and holds its status. `deps` must keep their identity, as
 * a new one opens the document again. `onFrameReady` hands the editor frame to the run, whenever it arrives;
 * `onFrameLoad` tells it of each of the frame's `load` events. `holdCollapseLock` locks the editor for Delete older
 * revisions, whatever the session says, until released. Each run's result is counted once, as the run
 * publishes it; an aborted run publishes nothing.
 */
export function useDocumentLoader(deps: LoaderDeps): {
  status: LoaderStatus
  onFrameReady: (frame: HTMLIFrameElement) => void
  onFrameLoad: () => void
  holdCollapseLock: (held: boolean) => void
} {
  const [status, dispatch] = useReducer(nextStatus, deps, firstStatus)
  const [frame] = useState(createFramePromise)
  const [frameLoads] = useState(createFrameLoads)
  const [collapseLock] = useState(createLockHold)

  useEffect(() => {
    const controller = new AbortController()
    const countLoad = countLoadResult(deps.publicLink ? 'public' : 'private')
    void loadDocument(deps, {
      frame: frame.promise,
      frameLoads,
      dispatch: (status) => {
        countLoad(status)
        dispatch(status)
      },
      signal: controller.signal,
      collapseLock,
    })
    return () => controller.abort()
  }, [deps, frame, frameLoads, collapseLock])

  const onFrameReady = useCallback(
    (editorFrame: HTMLIFrameElement) => {
      markDocsLoad(DocsLoadMark.FrameReady)
      frame.resolve(editorFrame)
    },
    [frame],
  )

  return { status, onFrameReady, onFrameLoad: frameLoads.loaded, holdCollapseLock: collapseLock.set }
}

/**
 * The run's first step, so the Loading Screen's first paint says it and never goes back a stage: a member's open checks
 * for an invite first, unless a public link just accepted one and redirected here; a share link's reads its node first
 */
function firstStatus(deps: LoaderDeps): LoaderStatus {
  if (deps.publicLink || deps.inviteJustAccepted?.()) {
    return { name: 'loading', step: 'node' }
  }
  return { name: 'loading', step: 'invite' }
}
