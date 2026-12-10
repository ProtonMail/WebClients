import { useState } from 'react'
import { useNavigate } from 'react-router-dom-v5-compat'

import { useConfig } from '@proton/app-context/useConfig'
import type { NodeMeta } from '@proton/docs-shared/BasicTypes'
import { EditorSystemMode } from '@proton/docs-shared/EditorSystemMode'
import { getDocumentActionUrl } from '@proton/docs-shared/URL/getDocumentActionUrl'
import { getDrive } from '~/drive-sdk/drive'
import useEffectOnce from '@proton/hooks/useEffectOnce'
import { useGetFlag } from '@proton/unleash/useGetFlag'

import { EditorFrame } from '~/components/document/EditorFrame'
import { useDocsSession } from '~/session/docsSession'
import { useApplication } from '~/utils/application-context'
import { DOCUMENT_EDITOR_PATH } from '~/utils/docs-url-bar'
import { reportDocumentCreated } from '~/utils/docsTelemetry'

import { ConversionFailure, convertFile, downloadFile } from '../__utils/convertFile'
import { convertInFrame } from '../__utils/convertInFrame'
import { createDocumentNextTo, trashNode } from '../__utils/documentFileActions'
import { createFramePromise } from '../__utils/useDocumentLoader'
import { useEditorThemeFor } from '~/utils/editorTheme'
import { useRealtimeClient } from '../__utils/useRealtimeClient'
import { DocumentShell } from './DocumentShell'
import { LoadingScreen } from './LoadingScreen'
import { OpenActionError } from './OpenActionError'
import type { CreateDocumentNode } from '../__utils/useCreateDocumentNode'

export type DocumentConverterProps = { source: NodeMeta; createDocumentNode: CreateDocumentNode; onRetry: () => void }

/**
 * `/doc?mode=convert` on v1: converts the imported file `source` into a new document (`convertFile`), in an editor
 * frame of its own under the Loading Screen, then replaces the URL with the `/doc` URL that opens the document. A
 * spreadsheet goes to legacy sheets' conversion. Runs once per mount: unmounting leaves the URL alone. Adapted from
 * `applications/docs/src/app/routes/(user)/(document)/doc/__components/DocumentConverter.tsx`, which shows its steps as
 * text and a raw error.
 */
export function DocumentConverter({ source, createDocumentNode, onRetry }: DocumentConverterProps) {
  const { logger } = useApplication()
  const { APP_VERSION } = useConfig()
  const client = useRealtimeClient()
  const session = useDocsSession()
  const { getAddresses } = session
  const isFlagEnabled = useGetFlag()
  const navigate = useNavigate()
  const theme = useEditorThemeFor('docs')
  const [frame] = useState(createFramePromise)
  const [failure, setFailure] = useState<ConversionFailure>()

  useEffectOnce(() => {
    const controller = new AbortController()
    const { signal } = controller

    convertFile(
      source,
      {
        getNodeHierarchy: (nodeUid) => getDrive().getNodeHierarchy(nodeUid),
        download: downloadFile,
        convert: async (data, dataType, convertSignal) => {
          const [address] = await getAddresses()
          return convertInFrame(
            frame.promise,
            { data, dataType },
            { userAddress: address?.Email ?? '', appVersion: APP_VERSION, isFlagEnabled, logger },
            convertSignal,
          )
        },
        createDocument: (node, canOrganize, name) =>
          createDocumentNextTo(node, canOrganize, createDocumentNode, name, 'doc', { signal, logger }),
        client,
        trash: trashNode,
        logger,
      },
      signal,
    ).then(
      (result) => {
        if (result.kind === 'converted') {
          // Created, even when the page has moved on meanwhile
          reportDocumentCreated(session.api, 'import')
        }
        if (signal.aborted) {
          return
        }
        if (result.kind === 'spreadsheet') {
          // Replaced, so Back doesn't come here again
          window.location.replace(
            getDocumentActionUrl({ type: 'sheet', mode: 'convert', ...source }, session.localId).toString(),
          )
          return
        }
        const { volumeId, linkId } = result.document
        const search = new URLSearchParams({ mode: 'open', volumeId, linkId })
        navigate({ pathname: DOCUMENT_EDITOR_PATH, search: `?${search}` }, { replace: true })
      },
      (error) => {
        if (signal.aborted) {
          return
        }
        logger.error('Failed to convert a file', error)
        setFailure(
          error instanceof ConversionFailure ? error : new ConversionFailure('conversionFailed', { cause: error }),
        )
      },
    )

    return () => controller.abort()
  })

  if (failure) {
    // Trying again would convert the same file to the same end
    const isRetryable = failure.reason !== 'unsupportedFormat' && failure.reason !== 'convertTooLarge'
    return (
      <OpenActionError
        reason={failure.reason}
        message={failure.editorMessage}
        onRetry={isRetryable ? onRetry : undefined}
      />
    )
  }

  return (
    <DocumentShell header={null} loadingScreen={<LoadingScreen status="converting" documentType="doc" />}>
      <EditorFrame onFrameReady={frame.resolve} systemMode={EditorSystemMode.Edit} logger={logger} theme={theme} />
    </DocumentShell>
  )
}
