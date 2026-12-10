import type { DocumentType, NodeMeta } from '@proton/docs-shared/BasicTypes'
import type { CopiedCommentInput } from '@proton/docs-shared/Bridge/ClientRequiresEditorMethods'
import { getDocumentActionUrl } from '@proton/docs-shared/URL/getDocumentActionUrl'
import { type NodeEntity, NodeType, type ProtonDriveClient, generateNodeUid, splitNodeUid } from '@proton/drive/sdk'
import { getDrive } from '~/drive-sdk/drive'
import { getAppHref } from '@proton/shared/lib/apps/helper'
import { APPS } from '@proton/shared/lib/constants'
import { getPlatformFriendlyDateForFileName } from '@proton/docs-shared/getPlatformFriendlyDateForFileName'
import { getDefaultDocumentName } from '@proton/docs-shared/isDefaultDocumentName'
import type { CommentThread } from '@proton-docs/realtime-sdk'

import { getIsSharedWithMe } from '~/drive-sdk/getIsSharedWithMe'
import { DOCUMENT_EDITOR_PATH } from '~/utils/docs-url-bar'
import { constructDriveFolderUrl } from '~/utils/open-drive-folder'
import type { EditorInvoker } from './EditorInvoker'
import type { useRealtimeClient } from './useRealtimeClient'
import type { CreateDocumentNode } from './useCreateDocumentNode'
import { getMyFilesNodeMeta } from './getMyFilesNodeMeta'
import { type WaitForCreatedNodeOptions, waitForCreatedNode } from './waitForCreatedNode'

type DocumentNode = Pick<NodeEntity, 'uid' | 'parentUid'>

export type SeedingClient = Pick<ReturnType<typeof useRealtimeClient>, 'seedInitialCommit'>

/** Seeds the copy Make a copy creates, and copies its comment threads onto it */
export type CopyingClient = Pick<ReturnType<typeof useRealtimeClient>, 'seedInitialCommit' | 'copyCommentThreads'>

/** The editor's methods Make a copy with comments calls */
export type CopyingEditor = Pick<EditorInvoker, 'exportData' | 'addCopiedCommentHeaders'>

/**
 * The folder a new document goes in: the document's own folder, as docs-core `UseCase/CreateNewDocument.ts` picks it.
 * None, so My files, when the user may not organize the document (`canOrganizeDocument`), it has no parent folder, or
 * there is no document of the user's to go next to, as for a public document's copy.
 */
function getSiblingFolder(node: DocumentNode | undefined, canOrganize: boolean): NodeMeta | undefined {
  if (!canOrganize || !node?.parentUid) {
    return undefined
  }
  const { volumeId, nodeId } = splitNodeUid(node.parentUid)
  return { volumeId, linkId: nodeId }
}

/** The doc2 URL that creates a text document next to `node`, or in My files when it is the bare doc2 URL. */
export function getNewDocumentHref(node: DocumentNode, canOrganize: boolean, localID: number | undefined): string {
  const url = new URL(getAppHref(DOCUMENT_EDITOR_PATH, APPS.PROTONDOCS, localID))
  const folder = getSiblingFolder(node, canOrganize)
  if (folder) {
    url.searchParams.set('mode', 'create')
    url.searchParams.set('volumeId', folder.volumeId)
    url.searchParams.set('parentLinkId', folder.linkId)
  }
  return url.toString()
}

/**
 * Creates a document of `documentType` in `getSiblingFolder`, under `name` or the one Drive offers when that is taken,
 * as docs-core `UseCase/CreateNewDocument.ts` and `UseCase/DuplicateDocument.ts` do. Resolves once Drive finds it
 * (`waitForCreatedNode`), so nothing opens it before.
 */
export async function createDocumentNextTo(
  node: DocumentNode | undefined,
  canOrganize: boolean,
  createDocumentNode: CreateDocumentNode,
  name: string,
  documentType: DocumentType,
  options?: WaitForCreatedNodeOptions,
): Promise<NodeMeta> {
  const folder = getSiblingFolder(node, canOrganize) ?? (await getMyFilesNodeMeta())
  const availableName = await getDrive().getAvailableName(
    generateNodeUid(folder.volumeId, folder.linkId),
    name,
    NodeType.File,
  )
  const { volumeId, linkId } = await createDocumentNode(folder, availableName, documentType)
  await waitForCreatedNode({ volumeId, linkId }, options)
  return { volumeId, linkId }
}

export async function createSpreadsheet(
  node: DocumentNode,
  canOrganize: boolean,
  createDocumentNode: CreateDocumentNode,
  options?: WaitForCreatedNodeOptions,
): Promise<NodeMeta> {
  return createDocumentNextTo(
    node,
    canOrganize,
    createDocumentNode,
    getDefaultDocumentName('sheet', getPlatformFriendlyDateForFileName()),
    'sheet',
    options,
  )
}

/**
 * Creates a text document named `name` in `getSiblingFolder` and has the SDK seed it with `state`, a whole yjs
 * document, as its first commit (ADR-0013): the copy Make a copy makes, and version history's restore as copy. Without
 * a `node`, as for a public document's copy, it goes in My files. Rejects with the SDK's `SeedError` or `DocsApiError` when the seed fails, which leaves the new document empty, as
 * /doc's does.
 */
export async function duplicateWithState(
  state: Uint8Array<ArrayBuffer>,
  name: string,
  {
    node,
    canOrganize,
    createDocumentNode,
    client,
    ...options
  }: {
    node?: DocumentNode
    canOrganize?: boolean
    createDocumentNode: CreateDocumentNode
    client: SeedingClient
  } & WaitForCreatedNodeOptions,
): Promise<NodeMeta> {
  const copy = await createDocumentNextTo(node, canOrganize ?? false, createDocumentNode, name, 'doc', options)
  await client.seedInitialCommit({ nodeMeta: copy, state })
  return copy
}

/**
 * The threads Make a copy can copy: the open ones, active comments and open suggestions, that the Docs API has. Resolved
 * comments and accepted or rejected suggestions stay behind (R-536).
 */
export function getCopyableThreads(threads: readonly CommentThread[] | undefined): CommentThread[] {
  return (threads ?? []).filter((thread) => thread.state === 'active' && !thread.isPlaceholder)
}

/**
 * Make a copy that keeps the open comment threads, `threads` (ADR-0024 of the realtime SDK): creates a text document
 * named `name` as `duplicateWithState` does, copies the threads onto it before its first commit, each comment signed by
 * the user with its original author and time as a header the editor writes, then seeds it with what the editor holds,
 * keeping the marks and suggestions of the threads copied. A thread that fails to copy is left out of the copy, its
 * mark removed and its suggestion rejected: `notCopied` counts them. Rejects as `duplicateWithState` does, or with the
 * SDK's error when it can't copy threads at all, as when the document's keys fail to load, which leaves the new
 * document empty.
 */
export async function duplicateWithComments(
  name: string,
  {
    node,
    canOrganize,
    createDocumentNode,
    client,
    editor,
    threads,
    ...options
  }: {
    node?: DocumentNode
    canOrganize?: boolean
    createDocumentNode: CreateDocumentNode
    client: CopyingClient
    editor: CopyingEditor
    threads: readonly CommentThread[]
  } & WaitForCreatedNodeOptions,
): Promise<{ copy: NodeMeta; notCopied: number }> {
  const comments = threads.flatMap((thread) => thread.comments.filter((comment) => !comment.isPlaceholder))
  const headed = await editor.addCopiedCommentHeaders(
    comments.map((comment): CopiedCommentInput => ({
      content: comment.content,
      type: comment.type,
      // A comment whose signature doesn't match its author's keys may not be theirs: the copy names no one for it
      authorAddress: comment.verification === 'invalid' ? undefined : comment.authorAddress,
      createTime: comment.createTime,
    })),
  )
  if (headed.length !== comments.length) {
    throw new Error(`The editor headed ${headed.length} of ${comments.length} copied comments`)
  }
  const contents = new Map(comments.map((comment, index) => [comment.id, headed[index]]))
  const copy = await createDocumentNextTo(node, canOrganize ?? false, createDocumentNode, name, 'doc', options)
  const { copiedMarkIds, failedMarkIds } = await client.copyCommentThreads({
    nodeMeta: copy,
    threads,
    // Every comment the SDK copies has its header: one without fails its thread, which the copy leaves out, as it
    // would otherwise read as the copier's own
    content: (comment) => {
      const headed = contents.get(comment.id)
      if (headed === undefined) {
        throw new Error(`Comment ${comment.id} has no copied header`)
      }
      return headed
    },
  })
  const state = await editor.exportData('yjs', { keepMarkIDs: copiedMarkIds })
  await client.seedInitialCommit({ nodeMeta: copy, state })
  return { copy, notCopied: failedMarkIds.length }
}

export function getDocumentHref(nodeMeta: NodeMeta, localID: number | undefined): string {
  const url = new URL(getAppHref(DOCUMENT_EDITOR_PATH, APPS.PROTONDOCS, localID))
  url.searchParams.set('mode', 'open')
  url.searchParams.set('volumeId', nodeMeta.volumeId)
  url.searchParams.set('linkId', nodeMeta.linkId)
  return url.toString()
}

/** The legacy sheets URL that opens the spreadsheet `nodeMeta`: sheets don't open in doc2. */
export function getSpreadsheetHref(nodeMeta: NodeMeta, localID: number | undefined): string {
  return getDocumentActionUrl({ type: 'sheet', mode: 'open', ...nodeMeta }, localID).toString()
}

/**
 * The Drive path of the folder holding `node`, as /doc's title menu builds it: Drive still addresses folders by share
 * ID. Shared with me when the user can't reach the folder, else the Drive root.
 */
export async function getDriveFolderPath(node: DocumentNode): Promise<string> {
  const hierarchy = await getDrive().getNodeHierarchy(node.uid)
  const root = hierarchy.at(0)
  const self = hierarchy.at(-1)
  const parentLinkId = node.parentUid ? splitNodeUid(node.parentUid).nodeId : undefined
  return constructDriveFolderUrl(parentLinkId, root?.deprecatedShareId, self ? getIsSharedWithMe(self) : false)
}

// Copied from `packages/docs-core/lib/DriveSDK/trash.tsx`, which doc2 must not import.
export async function trashNode(nodeUid: string): Promise<void> {
  await throwOnFailure(getDrive().trashNodes([nodeUid]))
}

// Copied from `packages/docs-core/lib/DriveSDK/trash.tsx`, which doc2 must not import.
export async function restoreNode(nodeUid: string): Promise<void> {
  await throwOnFailure(getDrive().restoreNodes([nodeUid]))
}

async function throwOnFailure(results: ReturnType<ProtonDriveClient['trashNodes']>) {
  for await (const result of results) {
    if (!result.ok) {
      throw new Error(`${result.error.name}: ${result.error.message}; UID=${result.uid}`)
    }
  }
}

/** Whether restoring failed because the document sat in a folder shared with the user, which only its owner can restore */
export function isInsufficientPermissionsError(error: unknown): boolean {
  return error instanceof Error && error.message.includes('Insufficient permissions')
}

/** The localStorage key of the count a Make a copy with comments leaves for its copy's window */
function getNotCopiedKey(linkId: string): string {
  return `docs-make-a-copy-not-copied:${linkId}`
}

/**
 * Leaves `count`, the threads Make a copy left out of `copy`, for the copy's own window to show when it opens: the
 * person reads the copy, not the window they copied from (R-536)
 */
export function leaveNotCopiedCount(copy: NodeMeta, count: number): void {
  try {
    localStorage.setItem(getNotCopiedKey(copy.linkId), String(count))
  } catch {
    // Storage refused: the copy opens without the notice
  }
}

/** Takes, once, the count `leaveNotCopiedCount` left for the document `linkId`: 0 when none */
export function takeNotCopiedCount(linkId: string): number {
  try {
    const key = getNotCopiedKey(linkId)
    const count = Number(localStorage.getItem(key))
    localStorage.removeItem(key)
    return Number.isInteger(count) && count > 0 ? count : 0
  } catch {
    return 0
  }
}
