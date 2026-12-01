import type { MockInstance } from 'vitest'

import { BridgeOriginProvider } from '@proton/docs-shared/Bridge/BridgeOriginProvider'

import { showHostBackdrop } from './HostBackdrop'

let postMessage: MockInstance<Window['postMessage']>

beforeEach(() => {
  postMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

it('tells the client a dialog is open until the last one hides', () => {
  const first = showHostBackdrop()
  const second = showHostBackdrop()

  first.hide()
  second.hide()
  second.hide()

  expect(postMessage.mock.calls.map(([message]) => message.open)).toEqual([true, true, true, false])
  expect(postMessage).toHaveBeenCalledWith(
    { type: 'docs-editor-modal-backdrop', open: false },
    BridgeOriginProvider.GetClientOrigin(),
  )
})
