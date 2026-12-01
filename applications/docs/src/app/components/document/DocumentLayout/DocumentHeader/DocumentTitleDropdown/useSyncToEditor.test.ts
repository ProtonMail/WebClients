import { DocumentState, type DocumentStateValues } from '@proton/docs-core/State/DocumentState'
import { SyncedEditorState } from '@proton/docs-shared/State/SyncedEditorState'
import { act, renderHook } from '@testing-library/react'

import { useSyncToEditor } from './useSyncToEditor'

type SyncedFlag = 'canOrganize' | 'wordCountEnabled'

function setup({ editorReady, property }: { editorReady: boolean; property: SyncedFlag }) {
  const documentState = new DocumentState({ ...DocumentState.defaults, editorReady } as DocumentStateValues)
  const syncedEditorState = new SyncedEditorState()
  const sent: boolean[] = []
  syncedEditorState.subscribeToAnyProperty((sentProperty, value) => {
    if (sentProperty === property) {
      sent.push(value as boolean)
    }
  })
  // The subscription reports the default at once; only what the hook sends counts
  sent.length = 0
  const hook = renderHook(({ value }) => useSyncToEditor(documentState, syncedEditorState, property, value), {
    initialProps: { value: false },
  })
  return { documentState, syncedEditorState, sent, hook }
}

describe('useSyncToEditor', () => {
  test.each<SyncedFlag>(['canOrganize', 'wordCountEnabled'])(
    'sends %s to a ready editor, and again when it changes',
    (property) => {
      const { syncedEditorState, sent, hook } = setup({ editorReady: true, property })

      hook.rerender({ value: true })

      expect(sent).toEqual([false, true])
      expect(syncedEditorState.getProperty(property)).toBe(true)
    },
  )

  test('sends it again once the editor is ready, which misses what came before', () => {
    const { documentState, sent, hook } = setup({ editorReady: false, property: 'canOrganize' })

    hook.rerender({ value: true })
    expect(sent).toEqual([])

    act(() => documentState.setProperty('editorReady', true))

    expect(sent).toEqual([true])
  })
})
