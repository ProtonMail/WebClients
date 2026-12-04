import { useEffect, useRef } from 'react'

/**
 * Covers the editor frame while a stopped session waits for the user's activity to retry it (`useAutoRetry`), and
 * takes the focus from it, so that pointer, wheel and key activity over the document reaches the page, which retries
 * the session. The editor is locked while the session is stopped, so nothing is lost. The cover goes with the retry,
 * and gives the focus back to the frame it took it from, rather than leave it on the page. The editor's caret is not
 * back with it: the editor drops it when it locks, whatever unlocks it.
 */
export function ActivityCatcher() {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const cover = ref.current
    const previous = document.activeElement
    cover?.focus({ preventScroll: true })
    return () => {
      // Unless the user has put the focus elsewhere meanwhile
      const focus = document.activeElement
      if (previous instanceof HTMLIFrameElement && (focus === cover || focus === document.body || focus === null)) {
        previous.focus({ preventScroll: true })
      }
    }
  }, [])

  return <div ref={ref} tabIndex={-1} className="absolute inset-0 outline-none" data-testid="activity-catcher" />
}
