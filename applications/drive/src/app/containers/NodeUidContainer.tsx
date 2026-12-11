import type { FC } from 'react';
import { useEffect, useMemo } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom-v5-compat';

import { Loader } from '@proton/atoms/Loader/Loader';
import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { getNodeAncestry } from '@proton/drive/modules/nodes';
import { NodeType, splitNodeUid } from '@proton/drive/sdk';

import useDriveNavigation from '../legacy/hooks/drive/useNavigate';
import { getDriveForVolume } from './getDriveForVolume';

const parseNodeUid = (nodeUid: string | undefined) => {
    if (!nodeUid) {
        return undefined;
    }
    try {
        const { volumeId, nodeId } = splitNodeUid(nodeUid);
        // The SDK only counts the parts: `abc~` or `~` would reach the API with an empty ID.
        return volumeId && nodeId ? { volumeId, nodeId } : undefined;
    } catch {
        return undefined;
    }
};

// Phase 1 of the volume-based URLs: `/n/:nodeUid` redirects to the share-based URL of the node.
export const NodeUidContainer: FC = () => {
    const { nodeUid } = useParams<{ nodeUid: string }>();
    const parsedUid = useMemo(() => parseNodeUid(nodeUid), [nodeUid]);
    const { redirectToLink, redirectToAlbum } = useDriveNavigation();
    const navigate = useNavigate();

    useEffect(
        function redirectNodeUidToShareUrl() {
            if (!nodeUid || !parsedUid) {
                return;
            }
            const { volumeId, nodeId } = parsedUid;
            // The user can leave the page before the lookup ends: never redirect them after that.
            let cancelled = false;
            // Replace, not push: Back must not return here, where the lookup would fail and redirect again.
            const redirectToNoAccess = () => navigate('/no-access', { replace: true });
            // Redirect (history replace) --> browser Back skips this route instead of reopening the node.
            const redirectToShareUrl = async () => {
                const ancestry = await getNodeAncestry(nodeUid, await getDriveForVolume(volumeId));
                if (cancelled) {
                    return;
                }
                if (!ancestry.ok) {
                    handleSdkError(ancestry.error, { showNotification: false });
                    redirectToNoAccess();
                    return;
                }
                const shareId = ancestry.value[0].deprecatedShareId;
                if (!shareId) {
                    redirectToNoAccess();
                    return;
                }
                const { type } = ancestry.value[ancestry.value.length - 1];
                if (type === NodeType.Album) {
                    redirectToAlbum(shareId, nodeId);
                    return;
                }
                redirectToLink(shareId, nodeId, type === NodeType.File || type === NodeType.Photo);
            };
            void redirectToShareUrl();
            return () => {
                cancelled = true;
            };
        },
        [nodeUid, parsedUid, navigate, redirectToLink, redirectToAlbum]
    );

    // A malformed node UID lands on the root, like any unknown page.
    if (!parsedUid) {
        return <Navigate to="/" replace />;
    }

    return <Loader size="medium" className="absolute inset-center" />;
};
