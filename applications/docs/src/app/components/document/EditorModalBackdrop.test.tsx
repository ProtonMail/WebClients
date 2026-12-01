import { fireEvent, render, screen } from '@testing-library/react'

import { EditorModalBackdrop } from './EditorModalBackdrop'

function renderBackdrop({ frame = new DOMRect() }: { frame?: DOMRect } = {}) {
  // The editor's frame, without loading a page in it (happy-dom doesn't).
  const focus = vi.fn()
  const iframe = document.createElement('div') as unknown as HTMLIFrameElement
  Object.defineProperty(iframe, 'contentWindow', { value: { focus } })
  iframe.getBoundingClientRect = () => frame
  render(<EditorModalBackdrop iframe={iframe} />)
  return { focus }
}

afterEach(() => {
  vi.restoreAllMocks()
})

it("leaves the editor frame's rectangle out of the dim, to whole device pixels", () => {
  vi.spyOn(window, 'devicePixelRatio', 'get').mockReturnValue(2)
  renderBackdrop({ frame: new DOMRect(0, 49.9, 1000.3, 600.6) })

  // Below a 49.9px header: 50 to 650.5, as the frame's edges land on device pixels.
  expect(screen.getByTestId('editor-modal-backdrop').style.clipPath).toContain(
    '0px 50px, 0px 650.5px, 1000.5px 650.5px, 1000.5px 50px',
  )
})

it('swallows a click on the dim around the frame, and keeps or puts focus in the editor', () => {
  const { focus } = renderBackdrop()
  const backdrop = screen.getByTestId('editor-modal-backdrop')

  const pointerDown = new PointerEvent('pointerdown', { bubbles: true, cancelable: true })
  backdrop.dispatchEvent(pointerDown)
  fireEvent.click(backdrop)

  expect(pointerDown.defaultPrevented).toBe(true)
  expect(focus).toHaveBeenCalledOnce()
})
