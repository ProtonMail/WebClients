import { useEffect, useCallback } from 'react'
import { useApi } from '@proton/app-context/useApi'
import { useApplication } from '~/utils/application-context'
import { reportSpreadsheetCreated } from '~/utils/sheetsTelemetry'
import { PostApplicationError } from '@proton/docs-core/Application/ApplicationEvent'
import { c } from 'ttag'
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader'
import { APPS } from '@proton/shared/lib/constants'
import { getAppHref } from '@proton/shared/lib/apps/helper'
import type {
  PublicDocumentPostMessageDataForCopying,
  PublicDocumentPostMessageEvent,
} from '~/components/document/public/utils'
import { useDocumentWindowAction } from '@proton/docs-shared/Hooks/useOpenDocument'
import { tmpConvertNewDocTypeToOld } from '@proton/docs-shared/Doc/convert-doc-type'
import type { DocumentAction } from '@proton/docs-shared/DocumentAction'
import OpenTracer from '@proton/docs-shared/Tracer/Module'

/**
 * A processing component that duplicates a document received from the tab opener. Once duplication completes,
 * the window will reroute to the new document.
 */
export function PublicDocumentCopier({ openAction }: { openAction: DocumentAction | null }) {
  const application = useApplication()
  const api = useApi()
  const openDocumentWindow = useDocumentWindowAction()

  const performCopy = useCallback(
    async (name: string, yjsData: Uint8Array<ArrayBuffer>) => {
      const documentType = tmpConvertNewDocTypeToOld(openAction?.type ?? 'doc')

      const duplicateDocument = application.duplicateDocumentUseCase
      const result = await duplicateDocument.executePublic(name, yjsData, documentType)

      if (result.isFailed()) {
        void OpenTracer.trace('boot_public_document_copier_duplicate_document_failed', { result: result.getError() })
        PostApplicationError(application.eventBus, {
          translatedError: c('Error')
            .t`An error occurred while attempting to duplicate the document. Please try again.`,
        })
      } else {
        if (documentType === 'sheet') {
          reportSpreadsheetCreated(api, 'copy')
        }
        const shell = result.getValue()
        void OpenTracer.trace('boot_public_document_copier_open_document_window', { mode: openAction?.mode })
        void openDocumentWindow({
          ...shell,
          type: openAction?.type ?? 'doc',
          mode: 'open',
          window: window,
        })
      }
    },
    [
      api,
      application.duplicateDocumentUseCase,
      application.eventBus,
      openAction?.mode,
      openAction?.type,
      openDocumentWindow,
    ],
  )

  const handleMessage = useCallback(
    (event: MessageEvent) => {
      if (event.origin !== new URL(getAppHref('/', APPS.PROTONDOCS)).origin) {
        console.error('Invalid origin: ', event.origin)
        return
      }

      if (event.data.type === ('data-for-copying' satisfies PublicDocumentPostMessageEvent)) {
        const { name, yjsData } = event.data.doc as PublicDocumentPostMessageDataForCopying
        void performCopy(name, yjsData)
      }
    },
    [performCopy],
  )

  useEffect(() => {
    window.opener.postMessage(
      { type: 'public-copier-ready' satisfies PublicDocumentPostMessageEvent },
      getAppHref('/', APPS.PROTONDOCS),
    )

    window.addEventListener('message', handleMessage)

    return () => {
      window.removeEventListener('message', handleMessage)
    }
  }, [handleMessage])

  return (
    <div className="bg-norm flex-column absolute left-0 top-0 flex h-full w-full items-center justify-center gap-4">
      <CircleLoader size="large" />
      <div className="text-center">{c('Info').t`Making a copy...`}</div>
    </div>
  )
}
