import { mimeTypeToProtonDocumentType } from './utils/mimetype'
import {
  type DriveEvent,
  type NodeEntity,
  type ProtonDriveClient,
  MemberRole,
  NodeType,
  ProtonDriveError,
  generateNodeUid,
} from '@protontech/drive-sdk'
import { useCallback, useRef, useState } from 'react'
import { useHomepageMessages } from './messages/HomepageMessagesProvider'
import type { HomepageMessages } from './messages/defaultHomepageMessages'
import { useEvent } from './utils/useEvent'
import { getFullPathFromAncestry } from './driveSdk/getFullPathFromAncestry'
import { getIsSharedWithMe } from './driveSdk/getIsSharedWithMe'
import { createDocumentItem } from './createDocumentItems'
import { useRecentsStore } from './useRecentsStore'
import { getRoleFromHierarchy } from './driveSdk/getRoleFromHierarchy'
import type { RecentDocumentsItemValue } from './recentDocumentsItem'
import { traceRecentsError } from './traceRecentsError'
import type { EventSubscriber, SDKEventListener } from './homepageViewUtils'
import type { Api } from './docsApi/api'
import type { Logger } from './utils/logger'
import type { CreateNotification } from './utils/notifications'
import type { ErrorTracking } from './utils/errorTracking'
import { getRecentDocuments, type GetRecentsResponse, type RecentDocumentAPIItem } from './docsApi/getRecentDocuments'

type UseRecentsProps = {
  drive: ProtonDriveClient
  eventSubscriber: EventSubscriber
  api: Api
  logger: Logger
  createNotification: CreateNotification
  errorTracking: ErrorTracking
  /** Loads the recents again, for a restored folder whose documents left them when it was trashed. */
  reloadRecents: () => void
}

export function useRecents({
  drive,
  eventSubscriber,
  api,
  logger,
  createNotification,
  errorTracking,
  reloadRecents,
}: UseRecentsProps) {
  const recentDocuments = useRecentsStore((state) => state.recentDocuments)
  const recentDocumentsInitialized = useRecentsStore((state) => state.recentDocumentsInitialized)

  const [isRecentsUpdating, setIsRecentsUpdating] = useState(false)
  // Only the latest load ends the updating state: an aborted one ends after the load that replaced it has started.
  const latestLoad = useRef<AbortSignal>(undefined)
  const trashedFolderUids = useRef(new Set<string>())
  // Documents a trash event took out of the recents: their restore event brings them back.
  const trashedDocumentUids = useRef(new Set<string>())

  const messages = useHomepageMessages()
  // Read when called: as a callback dependency, a locale change would reload the recents and resubscribe to events.
  const getMessages = useEvent(() => messages)

  const fetchRecents = useCallback(
    async (abort: AbortSignal) => {
      const { RecentDocuments: documents } = await api<GetRecentsResponse>(getRecentDocuments()).catch(
        (error: unknown) => {
          // Sentry drops ApiErrors (beforeSend in packages/shared/lib/helpers/sentry.ts): wrap it to get the failure reported.
          throw new Error('Failed to fetch recent documents', { cause: error })
        },
      )

      // Gather nodes to load
      const uidsToLoad = new Set<string>()
      for (const document of documents) {
        uidsToLoad.add(generateNodeUid(document.VolumeID, document.LinkID))
        for (const ancestorLinkID of document.AncestorIDs) {
          uidsToLoad.add(generateNodeUid(document.VolumeID, ancestorLinkID))
        }
      }

      // Load all the nodes
      const nodesByUid = new Map<string, NodeEntity>()
      try {
        for await (const node of drive.iterateNodes([...uidsToLoad], abort)) {
          if ('missingUid' in node) {
            errorTracking.addBreadcrumb({
              category: 'docs',
              level: 'warning',
              message: 'Missing node while iterating',
              data: {
                missingNodeUid: node.missingUid,
              },
            })
            logger.debug('[LoadRecentsWithDriveSDK] Node not found', { node })
          } else {
            nodesByUid.set(node.uid, node)
          }
        }
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
          throw error
        }
        // Any other error does not cause rejection of fetchRecents - we need to return whatever we were able to load

        logger.debug('[LoadRecentsWithDriveSDK] Error while iterating nodes', { error })
        const data: any = { error }
        if (error instanceof ProtonDriveError) {
          data.errorCause = error.cause // Explicitly logging it - debugging SDK and Sentry interaction
        }
        errorTracking.addBreadcrumb({
          category: 'docs',
          level: 'warning',
          message: 'Node iterator error',
          data,
        })
        // Split in two, otherwise it won't fully log
        errorTracking.addBreadcrumb({
          category: 'docs',
          level: 'info',
          message: 'Node iterator error - debug info 1/2',
          data: {
            documents,
          },
        })
        errorTracking.addBreadcrumb({
          category: 'docs',
          level: 'info',
          message: 'Node iterator error - debug info 2/2',
          data: {
            loadedNodes: [...nodesByUid.keys()],
            missingNodes: [...uidsToLoad].filter((nodeUid) => !nodesByUid.has(nodeUid)),
          },
        })
        // Creating new error to capture current stack
        const errorWithCurrentStack = new Error('fetchRecents failed at iterateNodes')
        errorWithCurrentStack.cause = error
        traceRecentsError(errorTracking, errorWithCurrentStack)
      }

      return { documents, nodesByUid }
    },
    [api, drive, logger, errorTracking],
  )

  const fetchRecentDocuments = useCallback(
    (abort: AbortSignal) => {
      setIsRecentsUpdating(true)
      latestLoad.current = abort
      return fetchRecents(abort)
        .then(({ documents, nodesByUid }) => {
          const { setRecentDocuments, setInitialized } = useRecentsStore.getState()

          const documentItems: RecentDocumentsItemValue[] = []
          for (const document of documents) {
            try {
              const documentUid = generateNodeUid(document.VolumeID, document.LinkID)
              const node = nodesByUid.get(documentUid)
              if (!node) {
                logger.debug('[LoadRecentsWithDriveSDK] Missing node for document', { document })
                continue
              }

              const documentDetails = getDocumentDetails(document, node, nodesByUid, getMessages().names)
              documentItems.push(createDocumentItem(node, documentDetails, getMessages().names))

              if (documentDetails.isSharedWithMe) {
                eventSubscriber.subscribeToSharedDocument(node.uid, node.treeEventScopeId)
              }
            } catch (error) {
              logger.debug('[LoadRecentsWithDriveSDK] Could not process document', { error, document })
              traceRecentsError(errorTracking, error)
            }
          }

          if (documents.length > documentItems.length) {
            createNotification({
              type: 'error',
              text: getMessages().loading.someRecentsFailed,
            })
          }

          // Known race: documents removed by events while fetching are restored here - fixed by next fetch
          setRecentDocuments(documentItems)
          setInitialized()
        })
        .catch((error) => {
          if (error instanceof Error && error.name === 'AbortError') {
            return
          }

          traceRecentsError(errorTracking, error)
          createNotification({
            type: 'error',
            text: getMessages().loading.recentsFailed,
          })
        })
        .finally(() => {
          if (latestLoad.current === abort) {
            setIsRecentsUpdating(false)
          }
        })
    },
    [fetchRecents, logger, eventSubscriber, createNotification, errorTracking, getMessages],
  )

  const updateRenamedDocumentInCache = useCallback((uniqueId: string, name: string) => {
    const { recentDocuments, updateDocument } = useRecentsStore.getState()

    const document = Object.values(recentDocuments).find((item) => {
      return `${item.volumeId}-${item.linkId}` === uniqueId
    })
    if (document) {
      updateDocument({ ...document, name })
    }

    return Promise.resolve() // For backwards compatibility
  }, [])

  const recentsListener: SDKEventListener = useCallback(
    async (event: DriveEvent) => {
      const { updateDocument, removeChildrenOf, removeDocument } = useRecentsStore.getState()

      if (event.type === 'node_deleted') {
        removeDocument(event.nodeUid)
      }

      if (event.type === 'node_updated') {
        const node = await drive.getNode(event.nodeUid)

        if (event.isTrashed) {
          if (node.type === NodeType.Folder) {
            if (getDocumentsInFolder(node.uid).length > 0) {
              trashedFolderUids.current.add(node.uid)
            }
            removeChildrenOf(node.uid)
          } else {
            if (useRecentsStore.getState().recentDocuments[node.uid]) {
              trashedDocumentUids.current.add(node.uid)
            }
            removeDocument(node.uid)
          }
        } else {
          if (mimeTypeToProtonDocumentType(node.mediaType)) {
            const { recentDocuments } = useRecentsStore.getState()
            const document = recentDocuments[node.uid]
            if (!document) {
              // Not in the recents: ignore it, unless a trash event took it out of them
              if (trashedDocumentUids.current.delete(node.uid)) {
                reloadRecents()
              }
              return
            }
            updateDocument(await loadDocument(drive, event.nodeUid, getMessages().names, document))
          } else if (node.type === NodeType.Folder) {
            const childrenOfUpdatedFolder = getDocumentsInFolder(node.uid)

            // In case we have children of the updated folder we'll only reload existing nodes
            if (childrenOfUpdatedFolder.length > 0) {
              await reloadDocuments(drive, errorTracking, childrenOfUpdatedFolder, getMessages().names)
            } else if (trashedFolderUids.current.delete(node.uid)) {
              reloadRecents()
            }
          }
        }
      }
    },
    [drive, errorTracking, getMessages, reloadRecents],
  )

  const removeDocument = useCallback((nodeUid: string) => {
    const { removeDocument } = useRecentsStore.getState()
    removeDocument(nodeUid)
  }, [])

  /** Shows moved documents in their new folder without waiting for their events. */
  const updateMovedDocuments = useCallback(
    async (nodeUids: string[]) => {
      const { recentDocuments } = useRecentsStore.getState()
      await reloadDocuments(
        drive,
        errorTracking,
        nodeUids.flatMap((nodeUid) => recentDocuments[nodeUid] ?? []),
        getMessages().names,
      )
    },
    [drive, errorTracking, getMessages],
  )

  return {
    fetchRecentDocuments,
    updateRenamedDocumentInCache,
    recentDocuments,
    recentDocumentsInitialized,
    isRecentsUpdating,
    removeDocument,
    recentsListener,
    updateMovedDocuments,
  }
}

function getDocumentDetails(
  document: RecentDocumentAPIItem,
  node: NodeEntity,
  nodesByUid: Map<string, NodeEntity>,
  names: HomepageMessages['names'],
) {
  // most immediate parent first, root last
  const ancestorsNodeUids = document.AncestorIDs.map((ancestorLinkID) =>
    generateNodeUid(document.VolumeID, ancestorLinkID),
  )
  const ancestors = ancestorsNodeUids.map((nodeUid) => {
    const ancestor = nodesByUid.get(nodeUid)
    if (!ancestor) {
      throw new Error(`Ancestor ${nodeUid} not preset in fetched items`)
    }
    return ancestor
  })
  // root first, most immediate parent last
  const ancestorsReversed = ancestors.toReversed()

  const isSharedWithMe = getIsSharedWithMe(node)

  return {
    isSharedWithMe,
    path: getFullPathFromAncestry(ancestorsReversed, names),
    ancestorsNodeUids,
    effectiveRole: getRoleFromHierarchy([node, ...ancestors]) ?? MemberRole.Viewer,
    lastOpenTime: document.LastOpenTime,
    deprecatedShareId: document.ContextShareID,
  }
}

/** The recents in the folder, at any depth. */
function getDocumentsInFolder(folderUid: string) {
  const { recentDocuments } = useRecentsStore.getState()
  return Object.values(recentDocuments).filter((document) => document.ancestorsNodeUids?.includes(folderUid))
}

async function reloadDocuments(
  drive: ProtonDriveClient,
  errorTracking: ErrorTracking,
  documents: RecentDocumentsItemValue[],
  names: HomepageMessages['names'],
) {
  const results = await Promise.allSettled(
    documents.map((document) =>
      loadDocument(drive, generateNodeUid(document.volumeId, document.linkId), names, document),
    ),
  )
  const { updateDocument } = useRecentsStore.getState()
  for (const result of results) {
    if (result.status === 'fulfilled') {
      updateDocument(result.value)
    } else {
      traceRecentsError(errorTracking, result.reason)
    }
  }
}

async function loadDocument(
  drive: ProtonDriveClient,
  nodeUid: string,
  names: HomepageMessages['names'],
  document?: RecentDocumentsItemValue,
) {
  const hierarchy = await drive.getNodeHierarchy(nodeUid)
  // Always present - getNodeHierarchy includes self (so at least 1 item)
  const node = hierarchy.at(-1) as NodeEntity

  // CAREFUL the order here is different than in getDocumentDetails!
  // root first, most immediate parent last
  const ancestors = hierarchy.slice(0, -1)
  // most immediate parent first, root last
  const ancestorsNodeUids = ancestors.toReversed().map(({ uid }) => uid)

  const isSharedWithMe = getIsSharedWithMe(node)

  return createDocumentItem(
    node,
    {
      isSharedWithMe,
      path: getFullPathFromAncestry(ancestors, names),
      ancestorsNodeUids,
      effectiveRole: getRoleFromHierarchy(hierarchy.toReversed()) ?? MemberRole.Viewer,
      lastOpenTime: document?.lastViewed.serverTimestamp ?? Date.now(),
      deprecatedShareId: document?.shareId,
    },
    names,
  )
}
