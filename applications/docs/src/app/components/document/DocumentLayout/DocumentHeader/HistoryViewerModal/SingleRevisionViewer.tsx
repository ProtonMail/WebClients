import { useConfig } from '@proton/app-context/useConfig'
import type { EditorInvoker } from '@proton/docs-core/Bridge/EditorInvoker'
import type { EditorOrchestratorInterface } from '@proton/docs-core/Services/Orchestrator/EditorOrchestratorInterface'
import type { DocumentType } from '@proton/docs-shared/BasicTypes'
import type { YjsState } from '@proton/docs-shared/YjsState'
import { EditorSystemMode } from '@proton/docs-shared/EditorSystemMode'
import { InternalEventBus } from '@proton/docs-shared/Events/InternalEventBus'
import { SyncedEditorState } from '@proton/docs-shared/State/SyncedEditorState'
import { EditorFrame } from '../../../EditorFrame'
import { useCallback, useEffect, useState } from 'react'
import { ClientToEditorBridge } from '@proton/docs-core/Bridge/ClientToEditorBridge'
import { useApplication } from '~/utils/application-context'
import { useEditorThemeFor } from '~/utils/editorTheme'
import { whatsNewDismissals } from '~/utils/whatsNewDismissals'
import { tmpConvertNewDocTypeToOld } from '@proton/docs-shared/Doc/convert-doc-type'
import { EventTypeEnum } from '@proton/docs-proto/Event/EventTypeEnum'
import type { FeatureFlag } from '@proton/unleash/Flags'
import { useFlag } from '@proton/unleash/useFlag'
import { c } from 'ttag'

export type SingleRevisionViewerProps = {
  state: YjsState
  onEditorInvokerRef: (editorInvoker: EditorInvoker) => void
  documentType: DocumentType
}

export function SingleRevisionViewer({ state, onEditorInvokerRef, documentType }: SingleRevisionViewerProps) {
  const { logger } = useApplication()
  const { APP_VERSION } = useConfig()
  const [editorInvoker, setEditorInvoker] = useState<EditorInvoker | null>(null)
  /** Set when the editor reports it cannot show this version, such as when its code fails to load. */
  const [hasIrrecoverableError, setHasIrrecoverableError] = useState(false)
  const theme = useEditorThemeFor(tmpConvertNewDocTypeToOld(documentType) === 'sheet' ? 'sheets' : 'docs')
  const isSheetsMountAfterInitialLoadDisabled = useFlag('SheetsMountAfterInitialLoadDisabled')

  useEffect(() => {
    if (editorInvoker) {
      void editorInvoker.setTheme(theme)
    }
  }, [editorInvoker, theme])
  const onFrameReady = useCallback(
    async (frame: HTMLIFrameElement) => {
      const orchestrator = {
        provideEditorInvoker: () => {},
        checkIfFeatureFlagIsEnabled: async (featureFlag: FeatureFlag) =>
          featureFlag === 'SheetsMountAfterInitialLoadDisabled' && isSheetsMountAfterInitialLoadDisabled,
        editorReportingError: (_error: string, extraInfo: { irrecoverable?: boolean }) => {
          // Not `logger.error`, which sends its arguments to Sentry: the editor's message may quote document content.
          logger.warn('Revision editor reported an error', { irrecoverable: Boolean(extraInfo.irrecoverable) })
          if (extraInfo.irrecoverable) {
            setHasIrrecoverableError(true)
          }
        },
      } as unknown as EditorOrchestratorInterface

      const bridge = new ClientToEditorBridge(
        frame,
        orchestrator,
        new InternalEventBus(),
        new SyncedEditorState(),
        whatsNewDismissals,
      )

      bridge.logger.setEnabled(false)

      const newEditorInvoker = bridge.editorInvoker
      setEditorInvoker(newEditorInvoker)

      newEditorInvoker
        .initializeEditor('DummyDocumentId', 'DummyUserAddress', 'Viewer', false, APP_VERSION)
        .catch(console.error)

      newEditorInvoker
        .receiveMessage({
          content: state,
          type: {
            wrapper: 'du',
          },
        })
        .catch(console.error)

      newEditorInvoker
        .receiveMessage({
          type: {
            wrapper: 'events',
            eventType: EventTypeEnum.ServerHasMoreOrLessGivenTheClientEverythingItHas,
          },
          content: new Uint8Array(),
        })
        .catch(console.error)

      newEditorInvoker.showEditor().catch(console.error)

      onEditorInvokerRef(newEditorInvoker)
    },
    [APP_VERSION, isSheetsMountAfterInitialLoadDisabled, logger, onEditorInvokerRef, state],
  )

  if (hasIrrecoverableError) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-[--text-weak]" role="alert">
        {c('Error').t`This version could not be loaded. Close the history and try again.`}
      </div>
    )
  }

  return (
    <EditorFrame
      systemMode={EditorSystemMode.Revision}
      onFrameReady={onFrameReady}
      logger={logger}
      documentType={documentType}
      theme={theme}
    />
  )
}
