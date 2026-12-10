import { useState } from 'react'
import { useNavigate } from 'react-router-dom-v5-compat'

import type { NodeMeta } from '@proton/docs-shared/BasicTypes'
import useEffectOnce from '@proton/hooks/useEffectOnce'
import { getPlatformFriendlyDateForFileName } from '@proton/docs-shared/getPlatformFriendlyDateForFileName'
import { c } from 'ttag'

import { useDocsSession } from '~/session/docsSession'
import { useApplication } from '~/utils/application-context'
import { DOCUMENT_EDITOR_PATH } from '~/utils/docs-url-bar'
import { reportDocumentCreated } from '~/utils/docsTelemetry'
import type { CreateDocumentNode } from './useCreateDocumentNode'
import { getMyFilesNodeMeta } from './getMyFilesNodeMeta'
import { waitForCreatedNode } from './waitForCreatedNode'

/**
 * Creates a text document in `parent`, or in My files without one, waits for Drive to find it, then replaces the URL
 * with the doc2 URL that opens it. Runs once per mount: unmounting during creation leaves the URL alone, even if the
 * document got created.
 * Creation goes through doc2's copy of docs-core's `useCreateDocumentNode`, /doc's production path.
 * Adapted from `applications/docs/src/app/routes/(user)/(document)/doc/page.tsx`, its `createNewDocInRoot`.
 */
export function useCreateDocument(parent: NodeMeta | undefined, createDocumentNode: CreateDocumentNode) {
  const { logger } = useApplication()
  const { api } = useDocsSession()
  const navigate = useNavigate()
  const [failed, setFailed] = useState(false)

  useEffectOnce(() => {
    const controller = new AbortController()
    const { signal } = controller

    async function createDocument() {
      const date = getPlatformFriendlyDateForFileName()
      const name = c('Title').t`Untitled document ${date}`
      const folder = parent ?? (await getMyFilesNodeMeta())
      if (signal.aborted) {
        return
      }
      const { volumeId, linkId } = await createDocumentNode(folder, name, 'doc')
      // Created, even when the page has moved on meanwhile
      reportDocumentCreated(api, 'blank')
      if (signal.aborted) {
        return
      }
      await waitForCreatedNode({ volumeId, linkId }, { signal, logger })
      if (signal.aborted) {
        return
      }
      const search = new URLSearchParams({ mode: 'open', volumeId, linkId })
      navigate({ pathname: DOCUMENT_EDITOR_PATH, search: `?${search}` }, { replace: true })
    }

    createDocument().catch((error) => {
      if (signal.aborted) {
        return
      }
      logger.error('Failed to create a document', error)
      setFailed(true)
    })

    return () => controller.abort()
  })

  return { failed }
}
