import type { LoggerInterface } from '@proton/docs-shared/logs'
import type { BroadcastSource } from '@proton/docs-shared/Bridge/BroadcastSource'
import type { ClientToEditorReplyMessage } from '@proton/docs-shared/Bridge/ClientToEditorMessage'
import type {
  EditorRequiresClientMethods,
  FileMenuAction,
  AppPlatform,
  WhatsNewProduct,
} from '@proton/docs-shared/Bridge/EditorRequiresClientMethods'
import type { EditorToClientInvokationMessage } from '@proton/docs-shared/Bridge/EditorToClientMessage'
import type { PendingMessage } from '@proton/docs-shared/Bridge/PendingMessage'
import type { ParamsExcludingFunctions } from '@proton/docs-shared/Bridge/Utils'
import type { CommentInterface } from '@proton/docs-shared/CommentInterface'
import type { CommentThreadInterface } from '@proton/docs-shared/CommentThreadInterface'
import type { SafeDocsUserState } from '@proton/docs-shared/Doc/DocsAwareness'
import type { RtsMessagePayload } from '@proton/docs-shared/Doc/RtsMessagePayload'
import type { SuggestionSummaryType } from '@proton/docs-shared/SuggestionType'
import { BridgeOriginProvider } from '@proton/docs-shared/Bridge/BridgeOriginProvider'
import { EditorBridgeMessageType } from '@proton/docs-shared/Bridge/EditorBridgeMessageType'
import type { EditorEvent, EditorEventData } from '@proton/docs-shared/Bridge/EditorEvent'
import { GenerateUUID } from '@proton/docs-shared/GenerateUuid'
import type { WordCountInfoCollection } from '@proton/docs-shared/WordCount/WordCountTypes'
import type { ErrorInfo } from 'react'
import type { FeatureFlag } from '@proton/unleash/Flags'
import type { SheetsPatchesType } from '@proton/docs-shared/SheetsPatchesType'
import type { SheetsActionType } from '@proton/docs-shared/SheetsActionType'
import type { TelemetryDocsEditorEvents, TelemetryDocsSheetsEditorEvents } from '@proton/shared/lib/api/telemetry'
import type { ThemeChoice } from '@proton/docs-shared/ThemeChoice'

/** Allows the editor to invoke methods on the client */
export class ClientInvoker implements EditorRequiresClientMethods {
  private pendingMessages: PendingMessage[] = []

  constructor(
    private clientFrame: Window,
    private readonly logger: LoggerInterface,
  ) {}

  editorRequestsPropagationOfUpdate(message: RtsMessagePayload, debugSource: BroadcastSource): Promise<void> {
    return this.invokeClientMethod('editorRequestsPropagationOfUpdate', [message, debugSource])
  }

  async editorReportingEvent(event: EditorEvent, data: EditorEventData[EditorEvent]): Promise<void> {
    return this.invokeClientMethod('editorReportingEvent', [event, data])
  }

  async editorReportingTelemetry(event: TelemetryDocsEditorEvents): Promise<void> {
    return this.invokeClientMethod('editorReportingTelemetry', [event])
  }

  async editorReportingSheetsTelemetry(
    event: TelemetryDocsSheetsEditorEvents,
    dimensions: Record<string, string>,
  ): Promise<void> {
    return this.invokeClientMethod('editorReportingSheetsTelemetry', [event, dimensions])
  }

  async getTypersExcludingSelf(threadId: string): Promise<string[]> {
    return this.invokeClientMethod('getTypersExcludingSelf', [threadId])
  }

  async createComment(content: string, threadID: string): Promise<CommentInterface | undefined> {
    return this.invokeClientMethod('createComment', [content, threadID])
  }

  async beganTypingInThread(threadID: string): Promise<void> {
    return this.invokeClientMethod('beganTypingInThread', [threadID])
  }

  async stoppedTypingInThread(threadID: string): Promise<void> {
    return this.invokeClientMethod('stoppedTypingInThread', [threadID])
  }

  async unresolveThread(threadId: string): Promise<boolean> {
    return this.invokeClientMethod('unresolveThread', [threadId])
  }

  async editComment(threadID: string, commentID: string, content: string): Promise<boolean> {
    return this.invokeClientMethod('editComment', [threadID, commentID, content])
  }

  async deleteComment(threadID: string, commentID: string): Promise<boolean> {
    return this.invokeClientMethod('deleteComment', [threadID, commentID])
  }

  async getAllThreads(): Promise<CommentThreadInterface[]> {
    return this.invokeClientMethod('getAllThreads', [])
  }

  async createCommentThread(
    commentContent: string,
    markID?: string,
    createMarkNode?: boolean,
  ): Promise<CommentThreadInterface | undefined> {
    return this.invokeClientMethod('createCommentThread', [commentContent, markID, createMarkNode])
  }

  async createSuggestionThread(
    suggestionID: string,
    commentContent: string,
    suggestionType: SuggestionSummaryType,
  ): Promise<CommentThreadInterface | undefined> {
    return this.invokeClientMethod('createSuggestionThread', [suggestionID, commentContent, suggestionType])
  }

  async resolveThread(threadId: string): Promise<boolean> {
    return this.invokeClientMethod('resolveThread', [threadId])
  }

  async acceptSuggestion(threadId: string, summary: string): Promise<boolean> {
    return this.invokeClientMethod('acceptSuggestion', [threadId, summary])
  }

  async rejectSuggestion(threadId: string, summary?: string): Promise<boolean> {
    return this.invokeClientMethod('rejectSuggestion', [threadId, summary])
  }

  async reopenSuggestion(threadId: string): Promise<boolean> {
    return this.invokeClientMethod('reopenSuggestion', [threadId])
  }

  async deleteThread(id: string): Promise<boolean> {
    return this.invokeClientMethod('deleteThread', [id])
  }

  async markThreadAsRead(id: string): Promise<void> {
    return this.invokeClientMethod('markThreadAsRead', [id])
  }

  async handleAwarenessStateUpdate(states: SafeDocsUserState[]): Promise<void> {
    return this.invokeClientMethod('handleAwarenessStateUpdate', [states])
  }

  async openLink(url: string): Promise<void> {
    return this.invokeClientMethod('openLink', [url])
  }

  async reportUserInterfaceError(
    error: Error,
    extraInfo: {
      irrecoverable?: boolean
      errorInfo?: ErrorInfo
      lockEditor?: boolean
    },
  ): Promise<void> {
    return this.invokeClientMethod('reportUserInterfaceError', [error, extraInfo])
  }

  async reportWordCount(wordCountInfo: WordCountInfoCollection): Promise<void> {
    return this.invokeClientMethod('reportWordCount', [wordCountInfo])
  }

  async updateFrameSize(size: number): Promise<void> {
    return this.invokeClientMethod('updateFrameSize', [size])
  }

  async showGenericAlertModal(message: string): Promise<void> {
    return this.invokeClientMethod('showGenericAlertModal', [message])
  }

  async showGenericInfoModal(props: { title: string; translatedMessage: string }): Promise<void> {
    return this.invokeClientMethod('showGenericInfoModal', [props])
  }

  async fetchExternalImageAsBase64(url: string): Promise<string | undefined> {
    return this.invokeClientMethod('fetchExternalImageAsBase64', [url])
  }

  async handleFileMenuAction(action: FileMenuAction): Promise<void> {
    return this.invokeClientMethod('handleFileMenuAction', [action])
  }

  async checkIfFeatureFlagIsEnabled(featureFlag: FeatureFlag): Promise<boolean> {
    return this.invokeClientMethod('checkIfFeatureFlagIsEnabled', [featureFlag])
  }

  async getDocumentUrl(): Promise<string> {
    return this.invokeClientMethod('getDocumentUrl', [])
  }

  async replaceDocumentUrl(url: string): Promise<void> {
    return this.invokeClientMethod('replaceDocumentUrl', [url])
  }

  public handleReplyFromClient(message: ClientToEditorReplyMessage): void {
    const pendingMessage = this.pendingMessages.find((m) => m.messageId === message.messageId)
    if (pendingMessage) {
      pendingMessage.resolve(message.returnValue)
      this.pendingMessages = this.pendingMessages.filter((m) => m !== pendingMessage)
    }
  }

  private async invokeClientMethod<K extends keyof EditorRequiresClientMethods>(
    functionName: K,
    args: ParamsExcludingFunctions<Parameters<EditorRequiresClientMethods[K]>>,
  ): Promise<Awaited<ReturnType<EditorRequiresClientMethods[K]>>> {
    const messageId = GenerateUUID()

    const message: EditorToClientInvokationMessage<K> = {
      type: EditorBridgeMessageType.EditorToClientInvokation,
      functionName,
      args,
      messageId,
    }

    this.logger.debug('Sending message to client', message)

    this.clientFrame.postMessage(message, BridgeOriginProvider.GetClientOrigin())

    return new Promise<Awaited<ReturnType<EditorRequiresClientMethods[K]>>>((resolve) => {
      this.pendingMessages.push({
        messageId,
        resolve,
      })
    })
  }

  async getAppPlatform(): Promise<AppPlatform> {
    return this.invokeClientMethod('getAppPlatform', [])
  }

  async reloadClient(): Promise<void> {
    return this.invokeClientMethod('reloadClient', [])
  }

  async storeSpreadsheetPatches(patches: unknown, updateHash: string, type?: SheetsPatchesType): Promise<void> {
    return this.invokeClientMethod('storeSpreadsheetPatches', [patches, updateHash, type])
  }

  async hasBasePatchesStored(): Promise<boolean> {
    return this.invokeClientMethod('hasBasePatchesStored', [])
  }

  async reportSheetsYjsDriftDetected(
    reason: 'local-differs-from-yjs' | 'local-change-not-observed-by-yjs' | 'both',
  ): Promise<void> {
    return this.invokeClientMethod('reportSheetsYjsDriftDetected', [reason])
  }

  async showYjsDriftDetectedErrorModal(driftLogDetails: Record<string, unknown>): Promise<void> {
    return this.invokeClientMethod('showYjsDriftDetectedErrorModal', [driftLogDetails])
  }

  async setSheetsThemeChoice(choice: ThemeChoice): Promise<void> {
    return this.invokeClientMethod('setSheetsThemeChoice', [choice])
  }

  async getWhatsNewDismissed(product: WhatsNewProduct): Promise<string[]> {
    return this.invokeClientMethod('getWhatsNewDismissed', [product])
  }

  async dismissWhatsNew(product: WhatsNewProduct, ids: string[]): Promise<void> {
    return this.invokeClientMethod('dismissWhatsNew', [product, ids])
  }

  async storeSpreadsheetAction(type: SheetsActionType, content: unknown): Promise<void> {
    return this.invokeClientMethod('storeSpreadsheetAction', [type, content])
  }
}
