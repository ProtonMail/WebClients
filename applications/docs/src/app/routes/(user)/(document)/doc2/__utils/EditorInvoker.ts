import { BridgeOriginProvider } from '@proton/docs-shared/Bridge/BridgeOriginProvider'
import type {
  ClientRequiresEditorMethods,
  CopiedCommentInput,
} from '@proton/docs-shared/Bridge/ClientRequiresEditorMethods'
import type { ClientToEditorInvokationMessage } from '@proton/docs-shared/Bridge/ClientToEditorMessage'
import { EditorBridgeMessageType } from '@proton/docs-shared/Bridge/EditorBridgeMessageType'
import type { EditorToClientReplyMessage } from '@proton/docs-shared/Bridge/EditorToClientMessage'
import type { ParamsExcludingFunctions } from '@proton/docs-shared/Bridge/Utils'
import type { DataTypesThatDocumentCanBeExportedAs } from '@proton/docs-shared/ExportableDataType'
import type { DocumentRoleType } from '@proton/docs-shared/Doc/DocumentRole'
import type { RtsMessagePayload } from '@proton/docs-shared/Doc/RtsMessagePayload'
import type { EditorInitializationConfig } from '@proton/docs-shared/EditorInitializationConfig'
import { GenerateUUID } from '@proton/docs-shared/GenerateUuid'
import type { SyncedEditorEvent, SyncedEditorStateValues } from '@proton/docs-shared/State/SyncedEditorState'
import type { YjsState } from '@proton/docs-shared/YjsState'
import type { UserSettings } from '@proton/shared/lib/interfaces/UserSettings'
import type { SerializedEditorState } from 'lexical'
import type { ThemeChoice } from '@proton/docs-shared/ThemeChoice'

export const EDITOR_CALL_TIMEOUT_MS = 10_000
/** An export, of the document or the selection, fetches its external images through the image proxy: far longer. */
export const EDITOR_EXPORT_TIMEOUT_MS = 120_000

type EditorMethodsCalledByDoc2 = Pick<
  ClientRequiresEditorMethods,
  | 'initializeEditor'
  | 'receiveMessage'
  | 'showEditor'
  | 'changeLockedState'
  | 'setTableOfContentsVisible'
  | 'loadUserSettings'
  | 'setTheme'
  | 'syncProperty'
  | 'getClientId'
  | 'broadcastPresenceState'
  | 'syncEvent'
  | 'exportData'
  | 'addCopiedCommentHeaders'
  | 'printAsPDF'
  | 'getCurrentSelection'
  | 'getCurrentEditorState'
  | 'getYDocAsJSON'
  | 'getDocumentState'
  | 'replaceEditorState'
  | 'toggleDebugTreeView'
  | 'showCommentsPanel'
  | 'handleCommentsChange'
  | 'handleTypingStatusChange'
  | 'handleCreateCommentMarkNode'
  | 'handleRemoveCommentMarkNode'
  | 'handleResolveCommentMarkNode'
  | 'handleUnresolveCommentMarkNode'
>

// Copied from `packages/docs-core/lib/Bridge/EditorInvoker.ts`, which doc2 must not import, with only the methods doc2
// calls.
// Unlike it, a call the editor doesn't answer within EDITOR_CALL_TIMEOUT_MS rejects instead of waiting forever.
export class EditorInvoker implements EditorMethodsCalledByDoc2 {
  private pendingMessages = new Map<string, (returnValue: unknown) => void>()

  constructor(private editorFrame: HTMLIFrameElement) {}

  async showEditor(): Promise<void> {
    return this.invokeEditorMethod('showEditor', [])
  }

  async receiveMessage(message: RtsMessagePayload): Promise<void> {
    return this.invokeEditorMethod('receiveMessage', [message])
  }

  async changeLockedState(locked: boolean): Promise<void> {
    return this.invokeEditorMethod('changeLockedState', [locked])
  }

  async setTableOfContentsVisible(visible: boolean): Promise<void> {
    return this.invokeEditorMethod('setTableOfContentsVisible', [visible])
  }

  async loadUserSettings(settings: UserSettings): Promise<void> {
    return this.invokeEditorMethod('loadUserSettings', [settings])
  }

  async setTheme(theme: ThemeChoice): Promise<void> {
    return this.invokeEditorMethod('setTheme', [theme])
  }

  async syncProperty(
    property: keyof SyncedEditorStateValues,
    value: SyncedEditorStateValues[keyof SyncedEditorStateValues],
  ): Promise<void> {
    return this.invokeEditorMethod('syncProperty', [property, value])
  }

  async getClientId(): Promise<number> {
    return this.invokeEditorMethod('getClientId', [])
  }

  async broadcastPresenceState(): Promise<void> {
    return this.invokeEditorMethod('broadcastPresenceState', [])
  }

  async syncEvent(event: SyncedEditorEvent): Promise<void> {
    return this.invokeEditorMethod('syncEvent', [event])
  }

  async exportData(
    format: DataTypesThatDocumentCanBeExportedAs,
    options?: { keepMarkIDs?: string[] },
  ): Promise<Uint8Array<ArrayBuffer>> {
    return this.invokeEditorMethod('exportData', options ? [format, options] : [format], EDITOR_EXPORT_TIMEOUT_MS)
  }

  async addCopiedCommentHeaders(comments: CopiedCommentInput[]): Promise<string[]> {
    return this.invokeEditorMethod('addCopiedCommentHeaders', [comments])
  }

  // The editor answers only once the user closes the print dialog, so this waits for no answer
  async printAsPDF(documentName?: string): Promise<void> {
    return this.invokeEditorMethod('printAsPDF', [documentName], null)
  }

  async getCurrentSelection(format: DataTypesThatDocumentCanBeExportedAs): Promise<string | null> {
    return this.invokeEditorMethod('getCurrentSelection', [format], EDITOR_EXPORT_TIMEOUT_MS)
  }

  async getCurrentEditorState(): Promise<SerializedEditorState | undefined> {
    return this.invokeEditorMethod('getCurrentEditorState', [])
  }

  async getYDocAsJSON(): Promise<unknown> {
    return this.invokeEditorMethod('getYDocAsJSON', [])
  }

  async getDocumentState(): Promise<YjsState> {
    return this.invokeEditorMethod('getDocumentState', [])
  }

  async replaceEditorState(state: SerializedEditorState): Promise<void> {
    return this.invokeEditorMethod('replaceEditorState', [state])
  }

  async toggleDebugTreeView(): Promise<void> {
    return this.invokeEditorMethod('toggleDebugTreeView', [])
  }

  async showCommentsPanel(): Promise<void> {
    return this.invokeEditorMethod('showCommentsPanel', [])
  }

  async handleCommentsChange(): Promise<void> {
    return this.invokeEditorMethod('handleCommentsChange', [])
  }

  async handleTypingStatusChange(threadId: string): Promise<void> {
    return this.invokeEditorMethod('handleTypingStatusChange', [threadId])
  }

  async handleCreateCommentMarkNode(markID: string): Promise<void> {
    return this.invokeEditorMethod('handleCreateCommentMarkNode', [markID])
  }

  async handleRemoveCommentMarkNode(markID: string): Promise<void> {
    return this.invokeEditorMethod('handleRemoveCommentMarkNode', [markID])
  }

  async handleResolveCommentMarkNode(markID: string): Promise<void> {
    return this.invokeEditorMethod('handleResolveCommentMarkNode', [markID])
  }

  async handleUnresolveCommentMarkNode(markID: string): Promise<void> {
    return this.invokeEditorMethod('handleUnresolveCommentMarkNode', [markID])
  }

  async initializeEditor(
    documentId: string,
    userAddress: string,
    documentRole: DocumentRoleType,
    isPublicMode: boolean,
    appVersion: string,
    editorInitializationConfig?: EditorInitializationConfig,
  ): Promise<void> {
    return this.invokeEditorMethod('initializeEditor', [
      documentId,
      userAddress,
      documentRole,
      isPublicMode,
      appVersion,
      editorInitializationConfig,
    ])
  }

  public handleReplyFromEditor(message: EditorToClientReplyMessage): void {
    const resolve = this.pendingMessages.get(message.messageId)
    if (resolve) {
      this.pendingMessages.delete(message.messageId)
      resolve(message.returnValue)
    }
  }

  private async invokeEditorMethod<K extends keyof EditorMethodsCalledByDoc2>(
    functionName: K,
    args: ParamsExcludingFunctions<Parameters<ClientRequiresEditorMethods[K]>>,
    timeoutMs: number | null = EDITOR_CALL_TIMEOUT_MS,
  ): Promise<ReturnType<ClientRequiresEditorMethods[K]>> {
    const contentWindow = this.editorFrame.contentWindow
    if (!contentWindow) {
      throw new Error(`Attempting to invoke ${functionName} before editor contentWindow is ready`)
    }

    const messageId = GenerateUUID()

    const message: ClientToEditorInvokationMessage<K> = {
      type: EditorBridgeMessageType.ClientToEditorInvokation,
      functionName,
      args,
      messageId,
    }

    return new Promise<ReturnType<ClientRequiresEditorMethods[K]>>((resolve, reject) => {
      const timeout =
        timeoutMs === null
          ? undefined
          : setTimeout(() => {
              this.pendingMessages.delete(messageId)
              reject(new Error(`Editor did not answer ${functionName} within ${timeoutMs} ms`))
            }, timeoutMs)

      this.pendingMessages.set(messageId, (returnValue) => {
        clearTimeout(timeout)
        resolve(returnValue as ReturnType<ClientRequiresEditorMethods[K]>)
      })

      contentWindow.postMessage(message, BridgeOriginProvider.GetEditorOrigin())
    })
  }
}
