import { useEffect } from 'react'

import type { DocumentState, PublicDocumentState } from '@proton/docs-core/State/DocumentState'
import type { SyncedEditorState, SyncedEditorStateValues } from '@proton/docs-shared/State/SyncedEditorState'

/**
 * Tells the editor a synced property, such as `canOrganize` or `wordCountEnabled`. It is sent again whenever the editor
 * becomes ready, since the editor misses what is sent before it listens.
 */
export function useSyncToEditor<Property extends keyof SyncedEditorStateValues>(
  documentState: DocumentState | PublicDocumentState,
  syncedEditorState: SyncedEditorState,
  property: Property,
  value: SyncedEditorStateValues[Property],
) {
  // `subscribeToProperty` also calls back at once, with the current value
  useEffect(
    () =>
      documentState.subscribeToProperty('editorReady', (ready) => {
        if (ready) {
          syncedEditorState.setProperty(property, value)
        }
      }),
    [documentState, syncedEditorState, property, value],
  )
}
