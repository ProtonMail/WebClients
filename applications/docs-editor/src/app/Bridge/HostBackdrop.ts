import { BridgeOriginProvider } from '@proton/docs-shared/Bridge/BridgeOriginProvider'

// The client keeps its own copy of these, in `components/document/EditorModalBackdrop.tsx` (docs).
const EDITOR_MODAL_BACKDROP_EVENT = 'docs-editor-modal-backdrop'
type EditorModalBackdropMessage = { type: typeof EDITOR_MODAL_BACKDROP_EVENT; open: boolean }

/** One entry per open dialog: the client's page stays dimmed until the last one hides. */
const openDialogs: object[] = []

function post() {
  const message: EditorModalBackdropMessage = { type: EDITOR_MODAL_BACKDROP_EVENT, open: openDialogs.length > 0 }
  window.parent.postMessage(message, BridgeOriginProvider.GetClientOrigin())
}

/** The editors' `showHostBackdrop`: dims the client's page around the editor while a dialog is open. */
export function showHostBackdrop() {
  const entry = {}
  openDialogs.push(entry)
  post()
  return {
    hide() {
      const index = openDialogs.indexOf(entry)
      if (index === -1) {
        return
      }
      openDialogs.splice(index, 1)
      post()
    },
  }
}
