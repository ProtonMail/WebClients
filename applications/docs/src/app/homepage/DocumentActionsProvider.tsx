import type { RecentDocumentsItem } from './recentDocumentsItem'
import { DeletePermanentlyDialog } from './DeletePermanentlyDialog'
import { APPS } from './utils/apps'
import { type ReactNode, useCallback, useMemo, useState } from 'react'
import { constructDriveFolderUrl } from './driveFolderUrl'
import { useEvent } from './utils/useEvent'
import { generateNodeUid, type ProtonDriveClient } from '@protontech/drive-sdk'
import { useHomepageMessages } from './messages/HomepageMessagesProvider'
import { deleteDocument, reportTrashError } from './driveSdk/trash'
import { DocumentActionsContext } from './documentActionsContext'
import { trashAndNotify, restoreAndNotify, handleRestoreError } from './driveSdk/trashRestoreNotify'
import { traceErrorSDK } from './driveSdk/traceErrorSDK'
import { useHomepageView } from './homepageViewContext'
import { useBulkTrash } from './driveSdk/useBulkTrash'
import { useBulkMove, type OpenMoveItemsModal } from './driveSdk/useBulkMove'
import { TelemetryEvent } from './utils/telemetry'

/** Opens the share modal the host renders. */
type OpenShareModal = (props: { drive: ProtonDriveClient; nodeUid: string }) => void

export type DocumentActionsProviderProps = {
  children: ReactNode
  drive: ProtonDriveClient
  openShareModal: OpenShareModal
  openMoveItemsModal: OpenMoveItemsModal
}

const TRASHED_LISTENERS = new Set<(id: string) => void>()
const RESTORED_LISTENERS = new Set<(id: string) => void>()

export function DocumentActionsProvider({
  children,
  drive,
  openShareModal,
  openMoveItemsModal,
}: DocumentActionsProviderProps) {
  const [renamingDocument, setRenamingDocument] = useState<RecentDocumentsItem>()
  const [isRenameSaving, setRenameSaving] = useState(false)
  const [currentlyTrashingId, setCurrentlyTrashingId] = useState<string | undefined>(undefined)
  const [currentlyRestoringId, setCurrentlyRestoringId] = useState<string | undefined>(undefined)

  const { reportTelemetry, createNotification, getAppHref, errorTracking, removeDocuments, updateRecentDocuments } =
    useHomepageView()
  const { documentActions: messages, trash: trashMessages } = useHomepageMessages()
  const [documentToDelete, setDocumentToDelete] = useState<RecentDocumentsItem>()
  const { trash: bulkTrash, isTrashing: isBulkTrashing } = useBulkTrash({ drive })
  const { move: bulkMove } = useBulkMove({ openMoveItemsModal })

  // Reloads here rather than in the row menu that listens, which leaves with the table once the recents are empty.
  const emit = useEvent((listeners: Set<(id: string) => void>, id: string) => {
    listeners.forEach((listener) => listener(id))
    // TODO (after SDK is fully rolled-out): use optimistic update, do not reload everything
    void updateRecentDocuments()
  })

  const open = useEvent(({ type, volumeId, linkId }: RecentDocumentsItem, source = 'normal') => {
    const pathname = type === 'spreadsheet' ? 'sheet' : 'doc'
    const to = `/${pathname}?mode=open&volumeId=${volumeId}&linkId=${linkId}`
    window.open(getAppHref(to, APPS.PROTONDOCS))
    reportTelemetry(source === 'trash' ? TelemetryEvent.document_opened_in_trash : TelemetryEvent.document_opened)
  })

  const share = useEvent(({ volumeId, linkId }: RecentDocumentsItem) => {
    openShareModal({
      drive,
      nodeUid: generateNodeUid(volumeId, linkId),
    })
    reportTelemetry(TelemetryEvent.document_shared)
  })

  const move = useEvent((document: RecentDocumentsItem, onMoved?: (moved: RecentDocumentsItem[]) => void) =>
    bulkMove([document], onMoved),
  )

  const startRename = useEvent((document: RecentDocumentsItem) => {
    if (isRenameSaving) {
      return
    }
    setRenamingDocument(document)
  })

  const cancelRename = useEvent((force = false) => {
    if (!force && isRenameSaving) {
      return
    }
    setRenamingDocument(undefined)
  })

  const rename = useEvent(async (document: RecentDocumentsItem, newName: string) => {
    setRenameSaving(true)
    try {
      try {
        await drive.renameNode(generateNodeUid(document.volumeId, document.linkId), newName)
        const successNotificationText = messages.renamed(newName)
        createNotification({
          text: <span className="whitespace-pre-wrap">{successNotificationText}</span>,
        })
      } catch (error) {
        traceErrorSDK(errorTracking, error, 'DocsRenameWithDriveSDK')
        throw error
      }
    } finally {
      cancelRename(true)
      setRenameSaving(false)
    }
    reportTelemetry(TelemetryEvent.document_renamed)
  })

  const isRenaming = useCallback(
    (document: RecentDocumentsItem) => {
      return renamingDocument?.linkId === document.linkId && renamingDocument?.volumeId === document.volumeId
    },
    [renamingDocument?.linkId, renamingDocument?.volumeId],
  )

  const openParent = useEvent(({ parentLinkId, shareId, isSharedWithMe }: RecentDocumentsItem) => {
    const to = constructDriveFolderUrl(parentLinkId, shareId, isSharedWithMe)
    window.open(getAppHref(to, APPS.PROTONDRIVE))
    reportTelemetry(TelemetryEvent.document_source_opened)
  })

  const trash = useEvent(async (document: RecentDocumentsItem) => {
    setCurrentlyTrashingId(document.uniqueId())

    const emitRestored = () => emit(RESTORED_LISTENERS, document.uniqueId())

    try {
      const nodeUid = generateNodeUid(document.volumeId, document.linkId)
      await trashAndNotify(
        drive,
        createNotification,
        errorTracking,
        nodeUid,
        emitRestored,
        !document.isSharedWithMe,
        trashMessages,
      )
    } catch (error) {
      reportTrashError(errorTracking, error)
      createNotification({
        type: 'error',
        text: messages.trashFailed,
      })
      setCurrentlyTrashingId(undefined)
      return
    }

    setCurrentlyTrashingId(undefined)
    emit(TRASHED_LISTENERS, document.uniqueId())
    reportTelemetry(TelemetryEvent.document_trashed)
  })

  const subscribeToTrashed = useEvent((listener: (id: string) => void) => {
    TRASHED_LISTENERS.add(listener)
    return () => {
      TRASHED_LISTENERS.delete(listener)
    }
  })

  const restore = useEvent(async (document: RecentDocumentsItem) => {
    setCurrentlyRestoringId(document.uniqueId())

    const emitTrashed = () => emit(TRASHED_LISTENERS, document.uniqueId())

    try {
      const nodeUid = generateNodeUid(document.volumeId, document.linkId)
      await restoreAndNotify(drive, createNotification, errorTracking, nodeUid, emitTrashed, trashMessages)
    } catch (error: any) {
      handleRestoreError(createNotification, errorTracking, error, trashMessages)
      setCurrentlyRestoringId(undefined)
      return
    }

    setCurrentlyRestoringId(undefined)
    emit(RESTORED_LISTENERS, document.uniqueId())
    reportTelemetry(TelemetryEvent.document_restored)
  })

  const subscribeToRestored = useEvent((listener: (id: string) => void) => {
    RESTORED_LISTENERS.add(listener)
    return () => {
      RESTORED_LISTENERS.delete(listener)
    }
  })

  const deletePermanently = useEvent(async (document: RecentDocumentsItem) => {
    setDocumentToDelete(document)
  })

  const deleteDocumentPermanently = useEvent(async (document: RecentDocumentsItem) => {
    const nodeUid = generateNodeUid(document.volumeId, document.linkId)
    try {
      await deleteDocument(drive, nodeUid)
    } catch (error) {
      reportTrashError(errorTracking, error)
      createNotification({
        type: 'error',
        text: messages.deleteFailed,
      })
      return
    }
    removeDocuments([nodeUid])
    createNotification({
      type: 'success',
      text: messages.deleted,
    })
    reportTelemetry(TelemetryEvent.document_permanently_deleted)
  })

  const value = useMemo(
    () => ({
      open,
      share,
      move,
      openParent,
      startRename,
      cancelRename,
      rename,
      isRenaming,
      isRenameSaving,
      trash,
      currentlyTrashingId,
      subscribeToTrashed,
      restore,
      currentlyRestoringId,
      subscribeToRestored,
      deletePermanently,
      bulkTrash,
      isBulkTrashing,
      bulkMove,
    }),
    [
      open,
      share,
      move,
      openParent,
      startRename,
      cancelRename,
      rename,
      isRenaming,
      isRenameSaving,
      trash,
      currentlyTrashingId,
      subscribeToTrashed,
      restore,
      currentlyRestoringId,
      subscribeToRestored,
      deletePermanently,
      bulkTrash,
      isBulkTrashing,
      bulkMove,
    ],
  )
  return (
    <DocumentActionsContext.Provider value={value}>
      {children}
      {documentToDelete && (
        <DeletePermanentlyDialog
          documentName={documentToDelete.name}
          onDelete={() => deleteDocumentPermanently(documentToDelete)}
          onClose={() => setDocumentToDelete(undefined)}
        />
      )}
    </DocumentActionsContext.Provider>
  )
}
