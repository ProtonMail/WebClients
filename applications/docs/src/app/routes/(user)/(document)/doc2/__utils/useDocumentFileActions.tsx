import { type ReactNode, useEffect, useRef, useState } from 'react'

import { useNotifications } from '@proton/app-context/useNotifications'
import { useGenericAlertModal } from '@proton/docs-shared/components/GenericAlert'
import { useMoveItemsModal } from '@proton/drive/public/moveItemsModal'
import { type NodeEntity, splitNodeUid } from '@proton/drive/sdk'
import type { NodeMeta } from '@proton/docs-shared/BasicTypes'
import { getAppHref } from '@proton/shared/lib/apps/helper'
import { APPS } from '@proton/shared/lib/constants'
import { getPlatformFriendlyDateForFileName } from '@proton/docs-shared/getPlatformFriendlyDateForFileName'
import { assignUrl } from '@proton/shared/lib/helpers/location'
import { getNewWindow } from '@proton/shared/lib/helpers/window'
import { type CommentThread, SeedError } from '@proton-docs/realtime-sdk'
import { c, msgid } from 'ttag'

import { getDrive } from '~/drive-sdk/drive'
import { getIsSharedWithMe } from '~/drive-sdk/getIsSharedWithMe'
import { useDocsSession } from '~/session/docsSession'
import { useApplication } from '~/utils/application-context'
import { reportDocumentCreated } from '~/utils/docsTelemetry'
import { useIsSheetsEnabled } from '~/utils/flags'
import { reportSpreadsheetCreated } from '~/utils/sheetsTelemetry'
import { MakeACopyPrompt } from '../__components/MakeACopyPrompt'
import { TrashedDocumentModal } from '../__components/TrashedDocumentModal'
import {
  type CopyingClient,
  type CopyingEditor,
  createSpreadsheet,
  duplicateWithComments,
  duplicateWithState,
  getCopyableThreads,
  getDocumentHref,
  getDriveFolderPath,
  getNewDocumentHref,
  getSpreadsheetHref,
  isInsufficientPermissionsError,
  leaveNotCopiedCount,
  restoreNode,
  takeNotCopiedCount,
  trashNode,
} from './documentFileActions'
import { canOrganizeDocument, type DocumentRole } from './getDocumentRole'
import { getNodeName } from './getNodeName'
import type { AlertProps } from './useStopFollowUps'
import type { CreateDocumentNode } from './useCreateDocumentNode'

export type TrashState = 'not_trashed' | 'trashing' | 'trashed' | 'restoring'

export type DocumentFileActions = {
  trashState: TrashState
  isCreatingSpreadsheet: boolean
  /** Make a copy runs, from the title menu or the version history: one at a time */
  isMakingACopy: boolean
  /** Opens a new window on doc2, which creates a text document next to this one, or in My files */
  newDocument: () => void
  /** Creates a spreadsheet next to this document, or in My files, and opens it on legacy sheets in a new window */
  newSpreadsheet: () => void
  /**
   * Copies what the editor holds into a new document, next to this one when the user may organize it and in My files
   * otherwise, and opens that in doc2 in a new window. On a document with open comments or suggestions, it first asks
   * whether the copy keeps them
   */
  makeACopy: () => void
  /**
   * Make a copy of a version history revision: seeds a new document with `state`, the revision's whole yjs document,
   * as Make a copy does, and opens it in doc2 in a window opened on the call. Settles once the copy has opened or its
   * error modal shows, and never rejects
   */
  makeACopyOfRevision: (state: Uint8Array<ArrayBuffer>) => Promise<void>
  /** Editors and admins only, of a document not shared directly */
  moveToFolder: () => void
  /** Editors and admins only, of a document not shared directly */
  moveToTrash: () => void
  /** Opens the document's Drive folder in a new window, or the Drive root when it can't be found */
  openProtonDrive: () => void
  /** The move modal, the trashed modal, and Make a copy's question and error modal */
  modals: ReactNode
}

type TrashStatus = {
  state: TrashState
  /** Trashed here rather than elsewhere or before opening, which offers Undo rather than Take out of trash */
  trashedInSession: boolean
}

/**
 * The title menu's Drive actions on the document `node`, as /doc's `DocumentTitleDropdown.tsx` and docs-core's
 * `AuthenticatedDocController` run them. Each does nothing without a node, move and trash nothing for a user who may
 * not organize the document (`canOrganizeDocument`), restore nothing for anyone but its owner, and Make a copy nothing
 * until the editor shows the document (`exportInvoker`); a revision's copy needs only its state. The trash state follows the node, so a document trashed or
 * restored elsewhere shows or leaves the trashed modal.
 */
export function useDocumentFileActions({
  node,
  role,
  createDocumentNode,
  client,
  exportInvoker,
  commentThreads,
}: {
  node: NodeEntity | undefined
  role: DocumentRole
  createDocumentNode: CreateDocumentNode
  /** Seeds the copy Make a copy creates, and copies comment threads onto it */
  client: CopyingClient
  exportInvoker: CopyingEditor | undefined
  /** The session's comment threads, which Make a copy may copy; undefined without comments */
  commentThreads?: readonly CommentThread[]
}): DocumentFileActions {
  const { logger } = useApplication()
  const session = useDocsSession()
  const { api } = session
  const { createNotification } = useNotifications()
  const isSheetsEnabled = useIsSheetsEnabled()
  const { moveItemsModal, showMoveItemsModal } = useMoveItemsModal()
  const [copyFailedModal, showCopyFailedModal] = useGenericAlertModal()
  const canOrganize = !!node && canOrganizeDocument(role, node)
  // Drive refuses to restore a document shared with the user, however it was shared: only its owner restores it
  const canRestore = !!node && !getIsSharedWithMe(node)

  // A failed trash or restore trusts only a node Drive read while it was in flight: an earlier read can be stale, as
  // after an Undo whose Drive event hasn't come yet
  const latestNodeRef = useRef(node)
  latestNodeRef.current = node
  const [trash, setTrash] = useState<TrashStatus>(() => ({
    state: node?.trashTime ? 'trashed' : 'not_trashed',
    trashedInSession: false,
  }))
  // One trash or restore at a time, also for clicks in the same tick, before the state shows it
  const trashBusyRef = useRef(false)
  const [isCreatingSpreadsheet, setIsCreatingSpreadsheet] = useState(false)
  const creatingSpreadsheetRef = useRef(false)
  const [isMakingACopy, setIsMakingACopy] = useState(false)
  const makingACopyRef = useRef(false)
  const [isAskingToCopyComments, setIsAskingToCopyComments] = useState(false)

  // Each read of the node from Drive wins, also one that says what the state says already: after an Undo whose Drive
  // event never came, the node still reads trashed, and a later trash elsewhere must show the modal. A trash or
  // restore in flight decides the state when it ends.
  useEffect(() => {
    const trashed = Boolean(node?.trashTime)
    setTrash((trash) =>
      trash.state === 'trashing' || trash.state === 'restoring'
        ? trash
        : { state: trashed ? 'trashed' : 'not_trashed', trashedInSession: trashed && trash.trashedInSession },
    )
  }, [node])

  // A copy Make a copy just opened here says how many threads it left out
  const linkId = node && splitNodeUid(node.uid).nodeId
  useEffect(() => {
    const notCopied = linkId ? takeNotCopiedCount(linkId) : 0
    if (notCopied > 0) {
      createNotification({ type: 'warning', text: getNotCopiedText(notCopied) })
    }
  }, [linkId, createNotification])

  const newDocument = () => {
    if (!node) {
      return
    }
    getNewWindow(getNewDocumentHref(node, canOrganize, session.localId))
  }

  const newSpreadsheet = () => {
    if (!node || !isSheetsEnabled || creatingSpreadsheetRef.current) {
      return
    }
    creatingSpreadsheetRef.current = true
    setIsCreatingSpreadsheet(true)
    // Opened on the click, so no popup blocker stops it after the creation
    const newWindow = getNewWindow()
    createSpreadsheet(node, canOrganize, createDocumentNode, { logger })
      .then(
        (nodeMeta) => {
          reportSpreadsheetCreated(api, 'blank')
          newWindow.handle.location.assign(getSpreadsheetHref(nodeMeta, session.localId))
        },
        (error) => {
          newWindow.close()
          logger.error('Failed to create a spreadsheet', error)
          createNotification({
            type: 'error',
            text: c('Error').t`An error occurred while creating a new document. Please try again.`,
          })
        },
      )
      .finally(() => {
        creatingSpreadsheetRef.current = false
        setIsCreatingSpreadsheet(false)
      })
  }

  /**
   * Make a copy's run, for what the editor holds and for a revision: one at a time, named as /doc names a copy, next to
   * this document when the user may organize it and in My files otherwise. `duplicate` creates the copy under the name
   * it is given; a failure closes the window and shows the error modal.
   */
  const copyIntoNewWindow = (
    duplicate: (copyName: string) => Promise<{ copy: NodeMeta; notCopied: number }>,
  ): Promise<void> => {
    const name = node && getNodeName(node)
    if (!node || !name || makingACopyRef.current) {
      return Promise.resolve()
    }
    makingACopyRef.current = true
    setIsMakingACopy(true)
    // Opened on the click, so no popup blocker stops it after the copy is made
    const newWindow = getNewWindow()
    // The name /doc gives a copy, untranslated as there. Mirrors `packages/docs-core/lib/UseCase/DuplicateDocument.ts`,
    // its `executePrivate`
    const copyName = `${name} (copy ${getPlatformFriendlyDateForFileName()})`
    // Started in a promise, so a duplicate that throws at once still closes the window and frees the next copy
    return Promise.resolve(copyName)
      .then(duplicate)
      .then(
        ({ copy, notCopied }) => {
          if (notCopied > 0) {
            leaveNotCopiedCount(copy, notCopied)
          }
          reportDocumentCreated(api, 'copy')
          newWindow.handle.location.assign(getDocumentHref(copy, session.localId))
        },
        (error) => {
          newWindow.close()
          logger.error('Failed to make a copy of the document', error)
          showCopyFailedModal(getCopyFailedAlert(error))
        },
      )
      .catch((error) => logger.error('Failed to open the copy of the document', error))
      .finally(() => {
        makingACopyRef.current = false
        setIsMakingACopy(false)
      })
  }

  const copyState = (getState: () => Promise<Uint8Array<ArrayBuffer>>) =>
    copyIntoNewWindow(async (copyName) => ({
      copy: await duplicateWithState(await getState(), copyName, {
        node,
        canOrganize,
        createDocumentNode,
        client,
        logger,
      }),
      notCopied: 0,
    }))

  const makeACopyWithoutComments = () => {
    if (exportInvoker) {
      void copyState(() => exportInvoker.exportData('yjs'))
    }
  }

  // From the question's click, so the copy's window opens on it
  const makeACopyWithComments = () => {
    const threads = commentThreads ?? []
    const copyable = getCopyableThreads(threads)
    // The open threads the Docs API doesn't have yet, still being created, stay behind as the failed ones do
    const left = threads.filter((thread) => thread.state === 'active' && thread.isPlaceholder).length
    if (exportInvoker) {
      void copyIntoNewWindow(async (copyName) => {
        const { copy, notCopied } = await duplicateWithComments(copyName, {
          node,
          canOrganize,
          createDocumentNode,
          client,
          logger,
          editor: exportInvoker,
          threads: copyable,
        })
        return { copy, notCopied: notCopied + left }
      })
    }
  }

  const makeACopy = () => {
    if (!exportInvoker || !node || makingACopyRef.current) {
      return
    }
    if (getCopyableThreads(commentThreads).length > 0) {
      setIsAskingToCopyComments(true)
    } else {
      makeACopyWithoutComments()
    }
  }

  const answerCopyComments = (withComments: boolean) => {
    setIsAskingToCopyComments(false)
    if (withComments) {
      makeACopyWithComments()
    } else {
      makeACopyWithoutComments()
    }
  }

  const makeACopyOfRevision = (state: Uint8Array<ArrayBuffer>) => copyState(async () => state)

  const moveToFolder = () => {
    if (node && canOrganize) {
      showMoveItemsModal({ drive: getDrive(), nodeUids: [node.uid] })
    }
  }

  const moveToTrash = () => {
    if (!node || !canOrganize || trashBusyRef.current || trash.state !== 'not_trashed') {
      return
    }
    trashBusyRef.current = true
    const nodeAtStart = node
    setTrash((trash) => ({ ...trash, state: 'trashing' }))
    trashNode(node.uid)
      .then(
        () => setTrash({ state: 'trashed', trashedInSession: true }),
        (error) => {
          logger.error('Failed to trash the document', error)
          createNotification({
            type: 'error',
            text: c('Error').t`An error occurred while attempting to trash the document. Please try again.`,
          })
          const readDuring = latestNodeRef.current !== nodeAtStart
          setTrash({
            state: readDuring && latestNodeRef.current?.trashTime ? 'trashed' : 'not_trashed',
            trashedInSession: false,
          })
        },
      )
      .finally(() => {
        trashBusyRef.current = false
      })
  }

  const restore = () => {
    if (!node || !canRestore || trashBusyRef.current || trash.state !== 'trashed') {
      return
    }
    trashBusyRef.current = true
    const nodeAtStart = node
    setTrash((trash) => ({ ...trash, state: 'restoring' }))
    restoreNode(node.uid)
      .then(
        () => setTrash({ state: 'not_trashed', trashedInSession: false }),
        (error) => {
          logger.error('Failed to restore the document', error)
          createNotification({
            type: 'error',
            text: isInsufficientPermissionsError(error)
              ? c('Error').t`Because this document was in a shared folder, only the folder owner can restore it`
              : c('Error').t`An error occurred while attempting to restore the document. Please try again.`,
          })
          const readDuring = latestNodeRef.current !== nodeAtStart
          setTrash((trash) =>
            readDuring && !latestNodeRef.current?.trashTime
              ? { state: 'not_trashed', trashedInSession: false }
              : { ...trash, state: 'trashed' },
          )
        },
      )
      .finally(() => {
        trashBusyRef.current = false
      })
  }

  const openProtonDrive = () => {
    if (!node) {
      return
    }
    // Opened on the click, so no popup blocker stops it after looking up the folder
    const newWindow = getNewWindow()
    getDriveFolderPath(node)
      .catch((error) => {
        logger.warn('Failed to find the Drive folder of the document, opening the Drive root', error)
        return '/'
      })
      .then((path) => newWindow.handle.location.assign(getAppHref(path, APPS.PROTONDRIVE, session.localId)))
  }

  const goToDrive = () => assignUrl(getAppHref('/', APPS.PROTONDRIVE, session.localId))

  return {
    trashState: trash.state,
    isCreatingSpreadsheet,
    isMakingACopy,
    newDocument,
    newSpreadsheet,
    makeACopy,
    makeACopyOfRevision,
    moveToFolder,
    moveToTrash,
    openProtonDrive,
    modals: (
      <>
        {moveItemsModal}
        {copyFailedModal}
        {isAskingToCopyComments && (
          <MakeACopyPrompt open onConfirm={answerCopyComments} onCancel={() => setIsAskingToCopyComments(false)} />
        )}
        {node && (
          <TrashedDocumentModal
            documentTitle={getNodeName(node) ?? ''}
            trashState={trash.state}
            trashedInSession={trash.trashedInSession}
            canRestore={canRestore}
            onRestore={restore}
            onGoToDrive={goToDrive}
          />
        )}
      </>
    ),
  }
}

/** The notice of a Make a copy with comments that left some threads behind (R-536) */
function getNotCopiedText(count: number): string {
  return c('Info').ngettext(
    msgid`${count} comment or suggestion couldn't be copied, and was left out of the copy.`,
    `${count} comments or suggestions couldn't be copied, and were left out of the copy.`,
    count,
  )
}

// Copied from `packages/docs-core/lib/AuthenticatedDocController/AuthenticatedDocController.ts`, its `duplicateDocument`:
// the generic failure message
function getCopyFailedAlert(error: unknown): AlertProps {
  if (error instanceof SeedError) {
    return {
      title: c('Title').t`Document Size Limit Exceeded`,
      translatedMessage: c('Error').t`This document is too large to copy. Download it to keep a copy of your work.`,
    }
  }
  return {
    title: c('Title').t`Something went wrong`,
    translatedMessage: c('Error').t`An error occurred while attempting to duplicate the document. Please try again.`,
  }
}
