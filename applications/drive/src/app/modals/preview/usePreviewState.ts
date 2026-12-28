import { useCallback, useEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { getNodeEffectiveRole } from '@proton/drive/modules/nodes';
import { RECENTLY_ACCESSED_PREVIEW_DELAY_MS, recentlyAccessed } from '@proton/drive/modules/recentlyAccessed';
import { loadThumbnail, useThumbnail } from '@proton/drive/modules/thumbnails';
import type { NodeEntity } from '@proton/drive/sdk';
import { AbortError, MemberRole, ProtonDriveError } from '@proton/drive/sdk';
import useLoading from '@proton/hooks/useLoading';
import { useFlag } from '@proton/unleash/useFlag';

import { getStreamContainer, getStreamMimeType } from '../../utils/isPreviewOrFallbackAvailable';
import { ContentPreviewMethod, downloadContent, getContentPreviewMethod } from './content';
import type { Drive } from './interface';
import { getNavigation } from './navigation';
import { getNodeActiveRevisionUid, getNodeMediaDuration, getNodeMimeType, getNodeName } from './nodeUtils';
import { getEffectivePreviewMethod, resolvePreviewOutput } from './resolvePreviewOutput';
import { useVideoStreaming } from './streaming';
import usePreviewActions from './usePreviewActions';
import { useVideoDiagnosticsListeners } from './useVideoDiagnosticsListeners';
import { createVideoDiagnostics, type VideoDiagnostics } from './videoDiagnostics';

export function usePreviewState({
    drive,
    nodeUid: passedNodeUid,
    previewableNodeUids,
    onNodeChange,
    verifySignatures = true,
    revisionUid,
}: {
    drive: Drive;
    nodeUid: string;
    previewableNodeUids?: string[];
    onNodeChange?: (nodeUid: string) => void;
    verifySignatures: boolean;
    revisionUid?: string;
}) {
    const streamPlayerAvailable = useFlag('DriveWebVideoStreaming');
    // A running preview keeps its playback path. Opening another file uses the current rollout value.
    const [enableStreamPlayer, setEnableStreamPlayer] = useState(streamPlayerAvailable);
    const [nodeUid, setNodeUid] = useState<string>(passedNodeUid);
    const nodeUidRef = useRef<string>(nodeUid);
    nodeUidRef.current = nodeUid;

    const [metadata, setMetadata] = useState<{
        node: NodeEntity;
        mimeType?: string;
        mediaDuration?: number;
        diagnostics?: VideoDiagnostics;
    }>();
    const { node, mimeType, mediaDuration, diagnostics } = metadata ?? {};
    const rootRef = useVideoDiagnosticsListeners(diagnostics);
    const [isLoading, withIsLoading] = useLoading(true);
    const [isContentLoading, withIsContentLoading] = useLoading(false);
    const [nodeData, setNodeData] = useState<
        { contents: Uint8Array<ArrayBuffer>[]; hasSignatureIssues: boolean } | undefined
    >(undefined);
    const [role, setRole] = useState<MemberRole>();
    const [errorMessage, setErrorMessage] = useState<string | undefined>(undefined);

    const activeRevisionUid = node ? getNodeActiveRevisionUid(node) : undefined;

    const thumbnailData = useThumbnail(activeRevisionUid);

    const previewMethod = node ? getContentPreviewMethod(node, mimeType) : undefined;
    const videoStreaming = useVideoStreaming({
        diagnostics,
        drive,
        nodeUid,
        mimeType,
        mediaDuration,
        enableStreamPlayer: enableStreamPlayer && !revisionUid,
    });
    const effectivePreviewMethod = getEffectivePreviewMethod(previewMethod, node, videoStreaming);

    useEffect(() => {
        if (!diagnostics) {
            return;
        }
        if (effectivePreviewMethod === ContentPreviewMethod.Buffer) {
            diagnostics.changeRoute('buffer');
        } else if (effectivePreviewMethod === ContentPreviewMethod.Download) {
            diagnostics.changeRoute('download');
        }
    }, [diagnostics, effectivePreviewMethod]);

    // Route changes replace their own timers. Dispose the journal only when the preview changes.
    useEffect(() => diagnostics?.stopTimer, [diagnostics]);

    const shouldIgnoreError = (nodeUid: string, error: unknown) => {
        return nodeUid !== nodeUidRef.current || error instanceof AbortError;
    };

    const loadMetadata = useCallback(() => {
        setMetadata(undefined);
        setNodeData(undefined);
        setErrorMessage(undefined);
        void withIsLoading(
            drive
                .getNode(nodeUid)
                .then(async (node) => {
                    if (nodeUidRef.current !== nodeUid) {
                        return;
                    }
                    const mimeType = getStreamMimeType(getNodeMimeType(node), getNodeName(node), revisionUid);
                    const mediaDuration = getNodeMediaDuration(node);
                    const journal =
                        enableStreamPlayer && !revisionUid && mimeType && getStreamContainer(mimeType)
                            ? createVideoDiagnostics(mimeType, node.activeRevision?.claimedSize, mediaDuration)
                            : undefined;
                    setMetadata({
                        node,
                        mimeType,
                        mediaDuration,
                        diagnostics: journal,
                    });
                    const effectiveRole = await getNodeEffectiveRole(node, drive);
                    if (nodeUidRef.current === nodeUid) {
                        setRole(effectiveRole);
                    }
                })
                .catch((error) => {
                    if (shouldIgnoreError(nodeUid, error)) {
                        return;
                    }

                    const errorMessage =
                        error instanceof ProtonDriveError ? error.message : c('Error').t`Unknown error`;
                    setErrorMessage(errorMessage);
                })
        );
    }, [drive, nodeUid, withIsLoading, enableStreamPlayer, revisionUid]);

    // Only count the node as accessed once the user stayed on its preview for a while.
    useEffect(() => {
        if (!node) {
            return;
        }
        const timeout = setTimeout(() => recentlyAccessed.report(drive, [nodeUid]), RECENTLY_ACCESSED_PREVIEW_DELAY_MS);
        return () => clearTimeout(timeout);
    }, [drive, node, nodeUid]);

    useEffect(() => {
        if (!activeRevisionUid || previewMethod === ContentPreviewMethod.Streaming) {
            return;
        }
        loadThumbnail(drive, {
            nodeUid,
            revisionUid: activeRevisionUid,
            thumbnailTypes: previewMethod === ContentPreviewMethod.Buffer ? ['sd'] : ['sd', 'hd'],
        });
    }, [nodeUid, activeRevisionUid, drive, previewMethod]);

    const loadContents = useCallback(
        (abortSignal: AbortSignal) => {
            if (!node || effectivePreviewMethod !== ContentPreviewMethod.Buffer) {
                return;
            }

            void withIsContentLoading(
                downloadContent(drive, nodeUid, abortSignal, revisionUid)
                    .then(({ contents, hasSignatureIssues }) => {
                        setNodeData({ contents, hasSignatureIssues });
                    })
                    .catch((error) => {
                        if (shouldIgnoreError(nodeUid, error)) {
                            return;
                        }

                        if (!abortSignal.aborted) {
                            diagnostics?.stopTimer();
                            diagnostics?.issue('buffer', 'file_read');
                        }
                        const errorMessage =
                            error instanceof ProtonDriveError ? error.message : c('Error').t`Unknown error`;
                        setErrorMessage(errorMessage);
                    })
            );
        },
        [drive, node, nodeUid, effectivePreviewMethod, revisionUid, withIsContentLoading, diagnostics]
    );

    // Metadata load is triggered by the node UID change.
    useEffect(() => {
        loadMetadata();
    }, [loadMetadata]);
    // To load the contents, we need to know info about the node and load content based on the mimetype etc.
    useEffect(() => {
        const ac = new AbortController();
        loadContents(ac.signal);
        return () => {
            ac.abort();
        };
    }, [loadContents]);

    const directRole = node?.directRole;
    const canShare = directRole === MemberRole.Admin;

    const navigation = getNavigation(nodeUid, previewableNodeUids, (newNodeUid) => {
        setEnableStreamPlayer(streamPlayerAvailable);
        setNodeUid(newNodeUid);
        setMetadata(undefined);
        setNodeData(undefined);
        setErrorMessage(undefined);
        onNodeChange?.(newNodeUid);
    });

    const actions = usePreviewActions({ drive, nodeUid, node, nodeData: nodeData?.contents, role });

    const isLargeThumbnailLoading = !thumbnailData?.hdUrl && thumbnailData?.hdStatus !== 'loaded';
    const largeThumbnail = thumbnailData?.hdUrl ? { url: thumbnailData.hdUrl } : undefined;
    const smallThumbnailUrl = thumbnailData?.sdUrl;

    const resolved = resolvePreviewOutput({
        previewMethod,
        node,
        videoStreaming,
        nodeData,
        largeThumbnail,
        smallThumbnailUrl,
        isContentLoading,
        isLargeThumbnailLoading,
        errorMessage,
        verifySignatures,
    });

    return {
        rootRef,
        diagnostics,
        node: {
            nodeUid,
            activeRevisionUid,
            name: resolved.name,
            mediaType: resolved.mediaType,
            sharedStatus: resolved.sharedStatus,
            displaySize: resolved.displaySize,
            contentSignatureIssueLabel: resolved.contentSignatureIssueLabel,
        },
        content: {
            mimeType,
            thumbnailUrl: resolved.thumbnailUrl,
            data: resolved.data,
            videoStreaming: resolved.videoStreaming,
            previewMethod: resolved.effectivePreviewMethod,
        },
        canShare,
        isLoading,
        isContentLoading: resolved.isContentLoading,
        errorMessage,
        navigation,
        actions,
    };
}
