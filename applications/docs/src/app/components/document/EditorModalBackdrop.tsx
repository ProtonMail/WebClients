import { useEffect, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'

// The editor keeps its own copy of these, in `Bridge/HostBackdrop.ts` (docs-editor).
/** The editor tells the client a dialog opened or closed in it. */
export const EDITOR_MODAL_BACKDROP_EVENT = 'docs-editor-modal-backdrop'
export type EditorModalBackdropMessage = { type: typeof EDITOR_MODAL_BACKDROP_EVENT; open: boolean }

/**
 * While a dialog is open in the editor, dims the page around the editor frame. The editor's dialog dims
 * the frame itself, with the same color and fade.
 *
 * The frame keeps its own clicks; the dim around it swallows them. It goes as soon as the editor's dialog
 * closes, while that dialog and its dim fade out: their fade hides that this hears of it a frame or so late.
 */
export type EditorModalBackdropProps = {
  iframe: HTMLIFrameElement
}

export function EditorModalBackdrop({ iframe }: EditorModalBackdropProps) {
  const [frame, setFrame] = useState(() => frameBox(iframe))

  useLayoutEffect(() => {
    const update = () => setFrame(frameBox(iframe))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(iframe)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [iframe])

  // It fades in as the editor's own backdrop does.
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(id)
  }, [])

  // The frame is drawn on whole device pixels: edges on fractional ones (a header 49.9px tall) leave a
  // hairline, half dimmed.
  const snap = (value: number) => Math.round(value * window.devicePixelRatio) / window.devicePixelRatio
  // Everything but the frame: the editor dims it, and it keeps its own clicks.
  const [left, top, right, bottom] = [frame.left, frame.top, frame.right, frame.bottom].map(snap)
  const aroundFrame = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${left}px ${top}px, ${left}px ${bottom}px, ${right}px ${bottom}px, ${right}px ${top}px, ${left}px ${top}px)`

  return createPortal(
    <div
      aria-hidden
      data-testid="editor-modal-backdrop"
      className="pointer-events-auto fixed inset-0"
      style={{
        zIndex: 899, // under the client's own modals and dropdowns ($z-indexes 'modals')
        background: 'var(--backdrop-norm)',
        clipPath: aroundFrame,
        opacity: shown ? 1 : 0,
        transition: `opacity ${FADE_MS}ms ease-out`,
      }}
      // Keeps focus in the editor, where the dialog is, or puts it back there, so Escape reaches the dialog.
      onPointerDown={(event) => event.preventDefault()}
      onClick={() => iframe.contentWindow?.focus()}
    />,
    document.body,
  )
}

const FADE_MS = 100

/** Where the editor's viewport is on the page: the frame's box inside its border. */
function frameBox(iframe: HTMLIFrameElement) {
  const rect = iframe.getBoundingClientRect()
  // From the rect, not clientWidth/clientHeight, which round to whole pixels before the snap.
  return {
    left: rect.left + iframe.clientLeft,
    top: rect.top + iframe.clientTop,
    right: rect.right - iframe.clientLeft,
    bottom: rect.bottom - iframe.clientTop,
  }
}
