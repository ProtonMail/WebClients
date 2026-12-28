import { sendErrorReport } from '@proton/drive/legacy/errorHandling';
import { useMoveItemsModal } from '@proton/drive/modals/moveItemsModal';
import { useSharingModal } from '@proton/drive/modals/sharingModal';
import { NodeType, getDrive, getDrivePerNodeType } from '@proton/drive/sdk';
import { useFlag } from '@proton/unleash/useFlag';
import isTruthy from '@proton/utils/isTruthy';

import useDriveNavigation from '../../../../legacy/hooks/drive/useNavigate';
import { useDetailsModal } from '../../../../modals/DetailsModal';
import { useRenameModal } from '../../../../modals/RenameModal';
import { useRevisionsModal } from '../../../../modals/RevisionsModal';
import { useDrivePreviewModal } from '../../../../modals/preview';
import { downloadManager } from '../../../../modules/download/DownloadManager';
import { getOpenInDocsInfo, openDocsOrSheetsDocument } from '../../../../utils/docs/openInDocs';
import { isPreviewOrFallbackAvailable } from '../../../../utils/isPreviewOrFallbackAvailable';
import { useTrashActions } from '../../../commonActions/useTrashActions';
import { useSearchViewStore } from '../store';

export const useSearchActions = () => {
    const enableStreamPlayer = useFlag('DriveWebVideoStreaming');
    const { detailsModal, showDetailsModal } = useDetailsModal();
    const { previewModal, showPreviewModal } = useDrivePreviewModal();
    const { renameModal, showRenameModal } = useRenameModal();
    const { sharingModal, showSharingModal } = useSharingModal();
    const { moveItemsModal, showMoveItemsModal } = useMoveItemsModal();
    const { revisionsModal, showRevisionsModal } = useRevisionsModal();

    const { navigateToNodeUid } = useDriveNavigation();
    const { trashItems } = useTrashActions();

    const handlePreview = (uid: string) => {
        const { getAllSearchResultItems } = useSearchViewStore.getState();

        showPreviewModal({
            nodeUid: uid,
            verifySignatures: false,
            previewableNodeUids: getAllSearchResultItems()
                .filter(
                    (item) =>
                        item.type !== NodeType.Folder &&
                        isPreviewOrFallbackAvailable(item.mediaType, item.size, item.name, enableStreamPlayer)
                )
                .map((item) => item.nodeUid),
            deprecatedContextShareId: '',
            // TODO: Search doesn't support photos for now so we can force getDrive
            drive: getDrive(),
        });
    };

    const handleOpenDocsOrSheets = (uid: string) => {
        const { getSearchResultItem } = useSearchViewStore.getState();
        const item = getSearchResultItem(uid);
        if (!item || !item.mediaType) {
            return;
        }

        const openInDocInfo = getOpenInDocsInfo(item.mediaType);
        if (openInDocInfo) {
            void openDocsOrSheetsDocument({
                uid: item.nodeUid,
                ...openInDocInfo,
            });
            return;
        }
    };

    const handleDownload = async (uids: string[], shouldScan?: boolean) => {
        const { getSearchResultItem } = useSearchViewStore.getState();
        const items = uids.map(getSearchResultItem).filter(isTruthy);

        if (items.length === 0) {
            return;
        }

        if (shouldScan) {
            await downloadManager.downloadAndScan(uids, { skipSignatureCheck: true });
        } else {
            await downloadManager.download(uids, { skipSignatureCheck: true });
        }
    };

    const handleDetails = (uid: string) => {
        showDetailsModal({ nodeUid: uid });
    };

    const handleRename = (uid: string) => {
        showRenameModal({ nodeUid: uid });
    };

    const handleTrash = async (uids: string[]) => {
        const { getSearchResultItem } = useSearchViewStore.getState();
        const items = uids
            .map(getSearchResultItem)
            .filter(isTruthy)
            .map((item) => ({ uid: item.nodeUid, parentUid: item.parentUid, type: item.type, name: item.name }));

        const itemsByDrive = Map.groupBy(items, (item) => getDrivePerNodeType(item.type));
        await Promise.all([...itemsByDrive.entries()].map(([drive, items]) => trashItems(drive, items)));
    };

    const handleGoToParent = async (uid: string, parentNodeUid: string) => {
        try {
            const { getSearchResultItem } = useSearchViewStore.getState();
            const item = getSearchResultItem(uid);
            const drive = item ? getDrivePerNodeType(item.type) : getDrive();
            await navigateToNodeUid(parentNodeUid, drive);
        } catch (e) {
            sendErrorReport(e);
        }
    };

    const handleMove = (uids: string[]) => {
        showMoveItemsModal({ drive: getDrive(), nodeUids: uids });
    };

    const handleShare = (uid: string) => {
        // TODO: Search doesn't support photos for now so we can force getDrive
        showSharingModal({ nodeUid: uid, drive: getDrive() });
    };

    const handleShowRevisions = (uid: string) => {
        // TODO: Search doesn't support photos for now but revision is only for files
        showRevisionsModal({ nodeUid: uid, drive: getDrive() });
    };

    return {
        modals: {
            previewModal,
            detailsModal,
            renameModal,
            sharingModal,
            moveItemsModal,
            revisionsModal,
        },
        handlePreview,
        handleDetails,
        handleRename,
        handleOpenDocsOrSheets,
        handleDownload,
        handleTrash,
        handleMove,
        handleGoToParent,
        handleShare,
        handleShowRevisions,
    };
};
