import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import { useConfig } from '@proton/app-context/useConfig'
import { useNotifications } from '@proton/app-context/useNotifications'
import { EditorSystemMode } from '@proton/docs-shared/EditorSystemMode'
import OpenTracer from '@proton/docs-shared/Tracer/Module'
import { useGenericAlertModal } from '@proton/docs-shared/components/GenericAlert'
import type { FileMenuAction } from '@proton/docs-shared/Bridge/EditorRequiresClientMethods'
import type { DataTypesThatDocumentCanBeExportedAs } from '@proton/docs-shared/ExportableDataType'
import { withPageTitle } from '@proton/docs-shared/withPageTitle'
import { getDrive } from '~/drive-sdk/drive'
import { TelemetryDocsEditorEvents } from '@proton/shared/lib/api/telemetry'
import { useGetFlag } from '@proton/unleash/useGetFlag'
import type { PrivateNodeMeta } from '@proton-docs/realtime-sdk'

import { EditorFrame } from '~/components/document/EditorFrame'
import { useDocsSession } from '~/session/docsSession'
import { useApplication } from '~/utils/application-context'
import { useDebugMode } from '~/utils/debug-mode-context'
import { reportDocumentDownloaded } from '~/utils/docsTelemetry'
import { useDocumentTheme, useReportEditorThemeInUse } from '~/utils/editorTheme'
import { useEvent } from '~/utils/misc'
import { usePrintShortcut } from '~/utils/printShortcut'

import { acceptInvitation, findPendingInvitations, hasInviteAccepted, takeInviteAccepted } from '../__utils/invitations'
import { type CommentChangeFailure, notifyCommentChangeFailure } from '../__utils/comments/commentChangeFailures'
import { exportAndDownload } from '../__utils/downloadExport'
import { createEditorTelemetry } from '../__utils/editorTelemetry'
import { reportOdtDownloaded } from '../__utils/reportOdtDownloaded'
import { fetchExternalImageAsBase64 } from '../__utils/fetchExternalImageAsBase64'
import { useSuggestionsAllowed } from '../__utils/flags'
import { getNodeName } from '../__utils/getNodeName'
import { renameDocument } from '../__utils/renameDocument'
import { handleFileMenuAction, openHelp } from '../__utils/handleFileMenuAction'
import { type LoaderDeps, commentsOf } from '../__utils/loadDocument'
import { LOADER_DOCUMENT_TYPE } from '../__utils/loaderDocumentType'
import { getLoadingScreenStatus, isLocked } from '../__utils/loadingScreen'
import { createVersionHistory } from '../__utils/NativeVersionHistory'
import { useCollapseBaseCommit } from '../__utils/useCollapseBaseCommit'
import { useDocumentFileActions } from '../__utils/useDocumentFileActions'
import { useDocumentLoader } from '../__utils/useDocumentLoader'
import { sendEditorBasics, useEditorBasicsInSync, useUserName } from '../__utils/useEditorBasics'
import { useLiveDocumentNode } from '../__utils/useLiveDocumentNode'
import { useLeaveWarning } from '../__utils/useLeaveWarning'
import { usePauseWhileAway } from '../__utils/usePauseWhileAway'
import { usePresenceBridge } from '../__utils/usePresenceBridge'
import { useRealtimeClient } from '../__utils/useRealtimeClient'
import { useAutoRetry } from '../__utils/useAutoRetry'
import { useSessionNotices } from '../__utils/useSessionNotices'
import { useSessionTelemetry } from '../__utils/useSessionTelemetry'
import { useStopFollowUps } from '../__utils/useStopFollowUps'
import { useEngineFallback } from '../__utils/useEngineFallback'
import { BootScreen } from './BootScreen'
import { BootstrapErrorPage } from './BootstrapErrorPage'
import { DocumentDebugMenu } from './DocumentDebugMenu'
import { DocumentHeaderV2 } from './DocumentHeaderV2'
import { DocumentShell } from './DocumentShell'
import { DocumentSizeLimitModal } from './DocumentSizeLimitModal'
import { useHistoryViewerModal } from './HistoryViewerModal'
import { ActivityCatcher } from './ActivityCatcher'
import { LoadingScreen } from './LoadingScreen'
import { SheetRedirect } from './SheetRedirect'
import { OpenActionError } from './OpenActionError'
import { SessionStatus } from './SessionStatus'
import { SquashSignatureCheckModal } from './SquashSignatureCheckModal'
import { useWordCountState } from './WordCount'
import type { CreateDocumentNode } from '../__utils/useCreateDocumentNode'

export type DocumentViewerV2Props = {
  nodeMeta: PrivateNodeMeta
  /** Creates the documents the title menu offers: a new spreadsheet, and Make a copy's */
  createDocumentNode: CreateDocumentNode
  /** Opens the document again from the start */
  onRetry: () => void
  /** Drive's Download: saves the document as docx once the editor shows it, then calls `onDownloadedOnOpen` */
  downloadOnOpen?: boolean
  onDownloadedOnOpen?: () => void
  /** `mode=history`: opens the version history once the editor shows the document, then calls onHistoryOpenedOnOpen */
  historyOnOpen?: boolean
  onHistoryOpenedOnOpen?: () => void
}

/**
 * Opens the text document `nodeMeta` for live editing, as far as the user's role allows, through the Loader
 * (`loadDocument.ts`), and renders its status: the Loading Screen over the page until the Reveal Point, an error page,
 * or the trashed document.
 */
export function DocumentViewerV2({
  nodeMeta,
  createDocumentNode,
  onRetry,
  downloadOnOpen,
  onDownloadedOnOpen,
  historyOnOpen,
  onHistoryOpenedOnOpen,
}: DocumentViewerV2Props) {
  const { logger, isPublicMode } = useApplication()
  const { APP_VERSION, API_URL } = useConfig()
  const docsSession = useDocsSession()
  const { uid, api, getUserSettings } = docsSession
  const isFlagEnabled = useGetFlag()
  const client = useRealtimeClient()
  const [wordCount, setWordCountInfo] = useWordCountState()
  const [modal, showModal] = useGenericAlertModal()
  const { isDebugMode, toggleDebugMode } = useDebugMode()
  const theme = useDocumentTheme('docs')
  const userName = useUserName()
  // Undefined until they load. Adapted from
  // `applications/docs/src/app/routes/(user)/(document)/doc/__components/PrivateHookChangesToEvents.tsx`
  const contactEmails = docsSession.useContactEmails()
  const { createNotification } = useNotifications()
  const suggestionsAllowed = useSuggestionsAllowed()
  // Stable, as the Loader builds the bridge with them once: each runs the latest render's code
  const sendBasics = useEvent<LoaderDeps['sendEditorBasics']>((editorInvoker, { hasComments }) =>
    sendEditorBasics(
      editorInvoker,
      {
        theme,
        userName,
        suggestionsEnabled: suggestionsAllowed && hasComments,
        getUserSettings: isPublicMode ? undefined : getUserSettings,
        contactEmails,
      },
      logger,
    ),
  )
  const onCommentChangeFailed = useEvent((failure: CommentChangeFailure) =>
    notifyCommentChangeFailure(createNotification, failure),
  )
  const checkFlag = useEvent(isFlagEnabled)
  const onWordCount = useEvent(setWordCountInfo)
  const onShowModal = useEvent(showModal)
  const onFileMenuAction = useEvent((action: FileMenuAction) =>
    handleFileMenuAction(
      action,
      { ...fileActions, openHelp, toggleDebugMode, print, download, seeVersionHistory },
      logger,
    ),
  )
  const fetchImage = useEvent((url: string) => fetchExternalImageAsBase64(url, { apiUrl: API_URL, uid }))
  const onPresenceUpdate = useEvent((update: Uint8Array<ArrayBuffer>) => receivePresenceFromEditor(update))
  // The name the title menu's Rename gave, until Drive reports the node renamed
  const [renamedName, setRenamedName] = useState<string>()
  const getDocumentName = useEvent(() => renamedName ?? (node && getNodeName(node)))
  // The viewer is keyed by the document, so these never change for it
  const [loaderDeps] = useState<LoaderDeps>(() => ({
    client,
    // Read when called: Drive's client is set up as the app starts
    drive: { getNodeHierarchy: (nodeUid) => getDrive().getNodeHierarchy(nodeUid) },
    nodeMeta,
    logger,
    appVersion: APP_VERSION,
    sendEditorBasics: sendBasics,
    getDocumentName,
    takeInviteJustAccepted: () => takeInviteAccepted(nodeMeta),
    inviteJustAccepted: () => hasInviteAccepted(nodeMeta),
    invitations: {
      find: (documentMeta, signal) => findPendingInvitations(api, documentMeta, signal),
      accept: acceptInvitation,
    },
    bridgeHandlers: {
      isFlagEnabled: checkFlag,
      onWordCount,
      showModal: onShowModal,
      onFileMenuAction,
      onPresenceUpdate,
      fetchExternalImageAsBase64: fetchImage,
      onCommentChangeFailed,
      telemetry: createEditorTelemetry(api),
      logger,
    },
  }))
  const { status, onFrameReady, onFrameLoad, holdCollapseLock } = useDocumentLoader(loaderDeps)

  const session = 'session' in status ? status.session : undefined
  const editorInvoker = 'editorInvoker' in status ? status.editorInvoker : undefined
  const revealed = status.name === 'revealed'
  useReportEditorThemeInUse({
    documentKey: nodeMeta.linkId,
    shown: revealed,
    product: 'docs',
    editorTheme: theme,
  })
  const openedTrashed = status.name === 'trashed'
  // Left open, the open tracer's attempt counts every later load in the tab as a redirect, and the third shows /doc's
  // Problems Detected alert
  const opened = revealed || openedTrashed
  useEffect(() => {
    if (opened) {
      void OpenTracer.resolveAttempt()
    }
  }, [opened])
  const role = ('role' in status && status.role) || 'Viewer'
  const node = useLiveDocumentNode('node' in status ? status.node : undefined)
  useEffect(() => setRenamedName(undefined), [node])
  const snapshot = useSyncExternalStore(session?.subscribe ?? subscribeToNothing, session?.getSnapshot ?? getNothing)
  const sessionComments = commentsOf(session)
  const suggestionsEnabled = suggestionsAllowed && sessionComments !== undefined
  const comments = useSyncExternalStore(
    sessionComments?.subscribe ?? subscribeToNothing,
    sessionComments?.getSnapshot ?? getNothing,
  )
  // The editor's lock, as the Loader computes it, for what edits the document outside the editor: the history's restore
  const editRefused = status.name === 'revealed' && status.editRefused
  const privateSession = session && 'collapseBaseCommit' in session ? session : undefined
  const collapse = useCollapseBaseCommit({ session: privateSession, holdLock: holdCollapseLock, logger })
  const isEditorLocked = !snapshot || isLocked({ snapshot, role, editRefused, collapsing: collapse.collapsing })
  // Delete older revisions, for the users /doc offers it to: signed in, able to edit, on a document with a base commit
  // (the realtime SDK's escape-size-locked spec, E2)
  const removeOlderRevisions = privateSession && role !== 'Viewer' && snapshot?.baseCommitId ? collapse : undefined

  const retryConnection = () => {
    // A second click, or doc2's own retry (`useAutoRetry`), may have left `stopped` already
    if (session?.getSnapshot().status.name !== 'stopped') {
      return
    }
    session.retry().catch((error) => logger.warn('Failed to reconnect the document session', error))
  }

  // Only once revealed does the editor hold the edits RTS replayed and its Lexical editor, which exports need
  const exportInvoker = revealed ? editorInvoker : undefined
  const fileActions = useDocumentFileActions({
    node,
    role,
    createDocumentNode,
    client,
    exportInvoker,
    commentThreads: comments?.threads,
  })
  const [historyModal, showHistoryModal] = useHistoryViewerModal({
    liveEditorInvoker: exportInvoker,
    locked: isEditorLocked,
    makeACopyOfRevision: fileActions.makeACopyOfRevision,
    isMakingACopy: fileActions.isMakingACopy,
    removeOlderRevisions,
  })
  // Out of the trash, restored here or elsewhere: a document opened trashed opens now, and a session that stopped
  // while RTS refused the trashed document reconnects (one still trying reconnects by itself)
  const leaveTrash = useEvent(() => (openedTrashed ? onRetry() : retryConnection()))
  const inTrash = fileActions.trashState === 'trashed' || fileActions.trashState === 'restoring'
  const wasInTrashRef = useRef(false)
  useEffect(() => {
    if (inTrash) {
      wasInTrashRef.current = true
    } else if (wasInTrashRef.current && fileActions.trashState === 'not_trashed') {
      wasInTrashRef.current = false
      leaveTrash()
    }
  }, [fileActions.trashState, inTrash, leaveTrash])
  // The title menu's Rename. The node shows the new name only once Drive reports it, so the name is kept until then.
  const renameTo = async (name: string) => {
    if (!node) {
      throw new Error('Cannot rename a document that has not loaded')
    }
    const newName = await renameDocument(node, name)
    setRenamedName(newName)
    return newName
  }
  const print = () => {
    if (!exportInvoker) {
      return
    }
    const name = getDocumentName()
    withPageTitle(document, name, () => exportInvoker.printAsPDF(name)).catch((error) =>
      logger.warn('Failed to print the document', error),
    )
  }
  const showComments = () => {
    exportInvoker?.showCommentsPanel().catch((error) => logger.warn('Failed to show the comments panel', error))
  }
  const saveAs = (format: DataTypesThatDocumentCanBeExportedAs, onSaved?: () => void) => {
    const name = node && getNodeName(node)
    if (!exportInvoker || !name) {
      return
    }
    exportAndDownload(exportInvoker, name, format)
      .then(onSaved)
      .catch((error) => logger.error('Failed to download the document', error))
  }
  // The Download menu's download is reported once saved; Drive's Download and the size-limit copy aren't, as on /doc
  const download = (format: DataTypesThatDocumentCanBeExportedAs) =>
    saveAs(format, () => {
      reportOdtDownloaded(api, format, TelemetryDocsEditorEvents.odt_downloaded)
      reportDocumentDownloaded(api, format)
    })
  const saveDocx = useEvent(() => saveAs('docx'))
  // The version history, read from the session's History Log as it opens, once the editor shows the document. A
  // restore replaces the live editor's state: an ordinary edit, sent as the editor's own are.
  const seeVersionHistory = () => {
    const name = node && getNodeName(node)
    if (!session || !exportInvoker || !name) {
      return
    }
    showHistoryModal({ versionHistory: createVersionHistory(session.getHistory()), documentName: name })
  }

  useSessionNotices(session)
  usePauseWhileAway(session)
  const waitingForActivity = useAutoRetry(session)
  useStopFollowUps(session, showModal)
  useSessionTelemetry(session, 'private')
  const fallingBack = useEngineFallback({
    status,
    visibility: 'private',
    appVersion: APP_VERSION,
    showAlert: showModal,
  })
  useLeaveWarning(session)
  useEditorBasicsInSync(exportInvoker, {
    theme,
    userName,
    suggestionsEnabled,
    wordCountEnabled: wordCount.isShown,
    contactEmails,
  })
  usePrintShortcut(exportInvoker ? print : undefined)
  const receivePresenceFromEditor = usePresenceBridge(session, editorInvoker)

  useEffect(() => {
    if (downloadOnOpen && exportInvoker && node) {
      onDownloadedOnOpen?.()
      saveDocx()
    }
  }, [downloadOnOpen, exportInvoker, node, onDownloadedOnOpen, saveDocx])
  // `mode=history`: the history opens once, at the Reveal Point, through the menu's See version history. Adapted from
  // `applications/docs/src/app/components/document/DocumentLayout/DocumentHeader/DocumentTitleDropdown/DocumentTitleDropdown.tsx`,
  // its history action mode
  // It waits for what See version history needs, so it never counts as opened when the history couldn't open
  useEffect(() => {
    if (historyOnOpen && exportInvoker && session && node && getNodeName(node)) {
      onHistoryOpenedOnOpen?.()
      onFileMenuAction({ type: 'see-version-history' })
    }
  }, [historyOnOpen, exportInvoker, node, session, onHistoryOpenedOnOpen, onFileMenuAction])

  // v1 crashed, and the page reloads on v0
  if (fallingBack) {
    return <BootScreen />
  }

  if (status.name === 'failed') {
    const { reason } = status
    if (reason === 'spreadsheet') {
      return <SheetRedirect />
    }
    if (reason === 'unsupported' || reason === 'unreadableUpdate' || reason === 'editorFailed') {
      return <OpenActionError reason={reason} onRetry={reason === 'unsupported' ? undefined : onRetry} />
    }
    return <BootstrapErrorPage failure={reason} onRetry={onRetry} />
  }

  const screenStatus = getLoadingScreenStatus(status)
  const header = node && (
    <DocumentHeaderV2
      node={node}
      role={role}
      participants={snapshot?.participants ?? []}
      editorInvoker={editorInvoker}
      exportInvoker={exportInvoker}
      wordCount={wordCount}
      trashState={fileActions.trashState}
      isCreatingSpreadsheet={fileActions.isCreatingSpreadsheet}
      isMakingACopy={fileActions.isMakingACopy}
      onFileMenuAction={onFileMenuAction}
      rename={{ to: renameTo }}
      // A viewer made an editor after the session opened has no comments until the document opens again
      hasComments={Boolean(sessionComments)}
      hasUnreadComments={comments?.hasUnread ?? false}
      onShowComments={exportInvoker && sessionComments && showComments}
      status={editorInvoker && snapshot && <SessionStatus snapshot={snapshot} onRetry={retryConnection} />}
    />
  )

  return (
    <DocumentShell
      header={header}
      loadingScreen={
        screenStatus && (
          <LoadingScreen
            status={screenStatus}
            documentType={LOADER_DOCUMENT_TYPE}
            onRetry={status.name === 'stopped' && status.retryable ? retryConnection : undefined}
          />
        )
      }
    >
      <div className="flex-column flex h-full w-full flex-nowrap">
        <div className="relative w-full flex-1">
          <EditorFrame
            onFrameReady={onFrameReady}
            onFrameLoad={onFrameLoad}
            systemMode={EditorSystemMode.Edit}
            logger={logger}
            theme={theme}
          />
          {waitingForActivity && <ActivityCatcher />}
        </div>
        {isDebugMode && session && 'squash' in session && snapshot && exportInvoker && (
          <DocumentDebugMenu session={session} snapshot={snapshot} editorInvoker={exportInvoker} client={client} />
        )}
        {modal}
        {historyModal}
        {fileActions.modals}
        <DocumentSizeLimitModal
          // From the Reveal Point: a document size-locked as it opens gets the modal once the editor shows it
          session={revealed ? session : undefined}
          canEdit={role !== 'Viewer'}
          onDownloadCopy={exportInvoker && saveDocx}
          removeOlderRevisions={removeOlderRevisions}
        />
        {session && 'answerSquashSignatureCheck' in session && (
          <SquashSignatureCheckModal
            // From the Reveal Point: a modal open as the editor shows takes the focus the editor asks for
            check={revealed ? snapshot?.squashSignatureCheck : undefined}
            onAnswer={(answer) => session.answerSquashSignatureCheck(answer)}
          />
        )}
      </div>
    </DocumentShell>
  )
}

const subscribeToNothing = () => () => {}
const getNothing = () => undefined
