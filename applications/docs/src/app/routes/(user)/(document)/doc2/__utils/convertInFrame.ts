import { GenerateUUID } from '@proton/docs-shared/GenerateUuid'
import type { LoggerInterface } from '@proton/docs-shared/logs'
import type { FeatureFlag } from '@proton/unleash/Flags'

import { ClientEditorBridge } from './ClientEditorBridge'
import { ConversionFailure, type ConvertibleDataType } from './convertFile'
import type { ClientHandler } from './createClientHandler'
import { EDITOR_EXPORT_TIMEOUT_MS } from './EditorInvoker'
import { EDITOR_FRAME_READY_TIMEOUT_MS, within } from './loadDocument'

/**
 * The calls a conversion frame answers. Its editor sends the imported document as its first update, wrapped
 * `conversion` (docs-shared `Doc/DocState.ts`), and an import it can't do as an irrecoverable error with the words to
 * show; nothing else it sends matters, and other calls get no reply.
 */
export function createConversionClientHandler({
  onConverted,
  onFailed,
  isFlagEnabled,
  logger,
}: {
  onConverted: (state: Uint8Array<ArrayBuffer>) => void
  onFailed: (failure: ConversionFailure) => void
  isFlagEnabled: (flag: FeatureFlag) => boolean
  logger: LoggerInterface
}): Partial<ClientHandler> {
  return {
    checkIfFeatureFlagIsEnabled: async (flag) => isFlagEnabled(flag),
    editorRequestsPropagationOfUpdate: async (message) => {
      if (message.type.wrapper === 'conversion') {
        onConverted(message.content)
      }
    },
    reportUserInterfaceError: async (error, extraInfo) => {
      // Not `logger.error`, which sends its arguments to Sentry: the editor's message may quote the file
      logger.warn('Conversion editor reported an error', { irrecoverable: Boolean(extraInfo?.irrecoverable) })
      if (extraInfo?.irrecoverable) {
        onFailed(new ConversionFailure('conversionFailed', { editorMessage: error.message || undefined }))
      }
    },
  }
}

/**
 * Has the editor in `frame`, a fresh one in Edit mode that no session feeds, import `data` as a new document, and
 * resolves with that document as one yjs update. Rejects with a `ConversionFailure` when the frame isn't ready within
 * `EDITOR_FRAME_READY_TIMEOUT_MS`, the editor can't import the file, or it says nothing for `EDITOR_EXPORT_TIMEOUT_MS`,
 * and with `signal`'s reason once it aborts. The bridge goes either way.
 */
export async function convertInFrame(
  frame: Promise<HTMLIFrameElement>,
  { data, dataType }: { data: Uint8Array<ArrayBuffer>; dataType: ConvertibleDataType },
  {
    userAddress,
    appVersion,
    isFlagEnabled,
    logger,
  }: {
    userAddress: string
    appVersion: string
    isFlagEnabled: (flag: FeatureFlag) => boolean
    logger: LoggerInterface
  },
  signal: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  const editorFrame = await within(frame, EDITOR_FRAME_READY_TIMEOUT_MS, signal).catch((error) => {
    throw signal.aborted ? error : new ConversionFailure('conversionFailed', { cause: error })
  })

  return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    let timeout: ReturnType<typeof setTimeout> | undefined
    let bridge: ClientEditorBridge | undefined
    const finish = () => {
      clearTimeout(timeout)
      bridge?.destroy()
      signal.removeEventListener('abort', abort)
    }
    // The first to settle wins: a promise ignores the rest
    const succeed = (state: Uint8Array<ArrayBuffer>) => {
      finish()
      resolve(state)
    }
    const fail = (error: unknown) => {
      finish()
      reject(error)
    }
    const abort = () => fail(signal.reason)

    signal.addEventListener('abort', abort, { once: true })
    timeout = setTimeout(
      () => fail(new ConversionFailure('conversionFailed', { cause: new Error('The editor did not convert in time') })),
      EDITOR_EXPORT_TIMEOUT_MS,
    )
    bridge = new ClientEditorBridge(
      editorFrame,
      createConversionClientHandler({ onConverted: succeed, onFailed: fail, isFlagEnabled, logger }),
      logger,
    )
    bridge.editorInvoker
      .initializeEditor(GenerateUUID(), userAddress, 'Editor', false, appVersion, {
        mode: 'conversion',
        data,
        type: { docType: 'doc', dataType },
      })
      .catch((error) => fail(new ConversionFailure('conversionFailed', { cause: error })))
  })
}
