import type { NodeMeta } from '@proton/docs-shared/BasicTypes'

import { useCreateDocument } from '../__utils/useCreateDocument'
import { DocumentShell } from './DocumentShell'
import { LoadingScreen } from './LoadingScreen'
import { OpenActionError } from './OpenActionError'
import type { CreateDocumentNode } from '../__utils/useCreateDocumentNode'

export type DocumentCreatorProps = { parent?: NodeMeta; createDocumentNode: CreateDocumentNode; onRetry: () => void }

// Adapted from `applications/docs/src/app/routes/(user)/(document)/doc/page.tsx`, its `creating_new_document` phase.
export function DocumentCreator({ parent, createDocumentNode, onRetry }: DocumentCreatorProps) {
  const { failed } = useCreateDocument(parent, createDocumentNode)

  if (failed) {
    return <OpenActionError reason="creationFailed" onRetry={onRetry} />
  }

  return <DocumentShell header={null} loadingScreen={<LoadingScreen status="creating" documentType="doc" />} />
}
