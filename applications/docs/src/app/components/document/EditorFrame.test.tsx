import { act, fireEvent, render, screen } from '@testing-library/react'

import { BridgeOriginProvider } from '@proton/docs-shared/Bridge/BridgeOriginProvider'
import { EditorSystemMode } from '@proton/docs-shared/EditorSystemMode'
import type { LoggerInterface } from '@proton/docs-shared/logs'

import { EditorFrame } from './EditorFrame'

beforeEach(() => {
  vi.spyOn(BridgeOriginProvider, 'GetEditorOrigin').mockReturnValue('https://docs-editor.proton.test')
})

afterEach(() => {
  vi.restoreAllMocks()
})

function fromEditor(open: boolean) {
  const iframe = document.querySelector('iframe')!
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'docs-editor-modal-backdrop', open },
        origin: 'https://docs-editor.proton.test',
        source: iframe.contentWindow,
      }),
    )
  })
}

it("dims the client's page while the editor's modal is open, and stops as soon as it closes", () => {
  render(
    <EditorFrame
      onFrameReady={() => {}}
      systemMode={EditorSystemMode.Edit}
      logger={{} as LoggerInterface}
      theme="light"
    />,
  )

  fromEditor(true)
  expect(screen.getByTestId('editor-modal-backdrop')).toBeInTheDocument()

  fromEditor(false)
  expect(screen.queryByTestId('editor-modal-backdrop')).not.toBeInTheDocument()
})

it("reports each of the iframe's load events", () => {
  const onFrameLoad = vi.fn()
  render(
    <EditorFrame
      onFrameReady={() => {}}
      onFrameLoad={onFrameLoad}
      systemMode={EditorSystemMode.Edit}
      logger={{} as LoggerInterface}
      theme="light"
    />,
  )

  fireEvent.load(document.querySelector('iframe')!)
  fireEvent.load(document.querySelector('iframe')!)

  expect(onFrameLoad).toHaveBeenCalledTimes(2)
})
