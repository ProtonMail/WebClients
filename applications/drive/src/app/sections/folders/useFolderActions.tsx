import { useUser } from '@proton/account/user/hooks';
import { useCopyItemsModal } from '@proton/drive/modals/copyItemsModal';
import { useCreateFolderModal } from '@proton/drive/modals/createFolderModal';
import { useMoveItemsModal } from '@proton/drive/modals/moveItemsModal';
import { useSharingModal } from '@proton/drive/modals/sharingModal';
import { uploadManager } from '@proton/drive/modules/upload';
import { generateNodeUid, getDrive, useDrive } from '@proton/drive/sdk';
import { useFlag } from '@proton/unleash/useFlag';

import { useUploadInput } from '../../legacy/hooks/drive/useUploadInput';
import { useCreateFileModal } from '../../modals/CreateFileModal';
import { useDetailsModal } from '../../modals/DetailsModal';
import { useFilesDetailsModal } from '../../modals/FilesDetailsModal';
import { useRenameModal } from '../../modals/RenameModal';
import { useReportAbuseModal } from '../../modals/ReportAbuseModal';
import { useRevisionsModal } from '../../modals/RevisionsModal';
import { useFileSharingModal } from '../../modals/SelectLinkToShareModal';
import { useDrivePreviewModal } from '../../modals/preview';
import { createDocument } from '../../utils/docs/openInDocs';
import { isPreviewOrFallbackAvailable } from '../../utils/isPreviewOrFallbackAvailable';
import { getPublicLinkIsExpired } from '../../utils/sdk/getPublicLinkIsExpired';
import type { FolderViewItem } from './useFolder.store';

type Props = {
    shareId: string;
    linkId: string;
    volumeId: string;
    allSortedItems: {
        nodeUid: string;
        name?: string;
        mimeType?: string;
        storageSize: number;
    }[];
    selectedItems: FolderViewItem[];
};

const toNodeUidsHelper = <T extends { volumeId: string; linkId: string }>(items: T[]): string[] =>
    items.map((item) => generateNodeUid(item.volumeId, item.linkId));

export const useFolderActions = ({ allSortedItems, selectedItems, shareId, linkId, volumeId }: Props) => {
    const { drive } = useDrive();
    const enableStreamPlayer = useFlag('DriveWebVideoStreaming');
    const uid = generateNodeUid(volumeId, linkId);

    // Upload hooks
    const {
        inputRef: fileInputRef,
        handleClick: handleFileClick,
        handleChange: handleFileChange,
    } = useUploadInput({ onUpload: (files) => uploadManager.upload(files, uid) });

    const {
        inputRef: folderInputRef,
        handleClick: handleFolderClick,
        handleChange: handleFolderChange,
    } = useUploadInput({ onUpload: (files) => uploadManager.upload(files, uid), forFolders: true });

    // Modal hooks
    const { previewModal, showPreviewModal } = useDrivePreviewModal();
    const { createFolderModal, showCreateFolderModal } = useCreateFolderModal();
    const { createFileModal, showCreateFileModal } = useCreateFileModal();
    const [fileSharingModal, showFileSharingModal] = useFileSharingModal();
    const { sharingModal, showSharingModal } = useSharingModal();
    const { detailsModal, showDetailsModal } = useDetailsModal();
    const { filesDetailsModal, showFilesDetailsModal } = useFilesDetailsModal();
    const { revisionsModal, showRevisionsModal } = useRevisionsModal();
    const { renameModal, showRenameModal } = useRenameModal();
    const { moveItemsModal, showMoveItemsModal } = useMoveItemsModal();
    const { copyModal, showCopyItemsModal } = useCopyItemsModal();
    const { reportAbuseModal, showReportAbuseModal } = useReportAbuseModal();
    const [user] = useUser();

    const getPreviewableNodeUids = () =>
        allSortedItems
            .filter((item) =>
                isPreviewOrFallbackAvailable(item.mimeType, item.storageSize, item.name, enableStreamPlayer)
            )
            .map((item) => item.nodeUid);

    const showPreview = () => {
        const item = selectedItems[0];
        if (!item) {
            return;
        }

        showPreviewModal({
            deprecatedContextShareId: shareId,
            nodeUid: item.uid,
            previewableNodeUids: getPreviewableNodeUids(),
            // Force getDrive as it's folder section
            drive: getDrive(),
        });
    };

    const showPreviewForNode = (nodeUid: string) => {
        showPreviewModal({
            deprecatedContextShareId: shareId,
            nodeUid,
            previewableNodeUids: getPreviewableNodeUids(),
            // Force getDrive as it's folder section
            drive: getDrive(),
        });
    };

    const createFolder = () => showCreateFolderModal({ parentFolderUid: uid });

    const createNewDocument = () => {
        void createDocument({ type: 'doc', parentUid: uid });
    };

    const createNewSheet = () => {
        void createDocument({ type: 'sheet', parentUid: uid });
    };

    const moveAction = () => showMoveItemsModal({ drive: getDrive(), nodeUids: toNodeUidsHelper(selectedItems) });

    const copyAction = () => showCopyItemsModal({ drive: getDrive(), itemsToCopy: selectedItems });

    const renameAction = () => {
        const item = selectedItems[0];
        if (!item) {
            return;
        }

        showRenameModal({
            nodeUid: item.uid,
        });
    };

    const showDetails = () => {
        if (selectedItems.length === 1) {
            const item = selectedItems[0];
            void showDetailsModal({ nodeUid: item.uid });
        } else if (selectedItems.length > 1) {
            void showFilesDetailsModal({
                nodeUids: selectedItems.map((item) => generateNodeUid(item.volumeId, item.linkId)),
            });
        }
    };

    const createShareLink = () => {
        if (selectedItems.length === 1) {
            const item = selectedItems[0];
            showSharingModal({
                nodeUid: generateNodeUid(item.volumeId, item.linkId),
                // For folder section so we can force getDrive
                drive: getDrive(),
            });
        } else {
            // In case nothing is selected we share the active folder
            // For folder section so we can force getDrive
            showSharingModal({ nodeUid: generateNodeUid(volumeId, linkId), drive: getDrive() });
        }
    };

    const createShare = () => showFileSharingModal({ showSharingModal: showSharingModal });

    const getPublicLinkInfo = async () => {
        if (selectedItems.length === 1) {
            const item = selectedItems.at(0);
            if (!item) {
                return;
            }
            const shareResult = await drive.getSharingInfo(item.uid);
            return {
                url: shareResult?.urlAccess?.url,
                isExpired: getPublicLinkIsExpired(shareResult?.urlAccess?.expirationTime),
            };
        }
    };

    const reportAbuseAction = () => {
        const nodeUid = selectedItems[0]?.uid || uid;

        showReportAbuseModal({
            drive: getDrive(),
            nodeUid: nodeUid,
            prefilled: { email: user.Email },
        });
    };

    return {
        // Upload
        uploadFile: { fileInputRef, handleFileClick, handleFileChange },
        uploadFolder: { folderInputRef, handleFolderClick, handleFolderChange },
        // Modal actions
        actions: {
            showPreviewModal: showPreview,
            showPreviewForNode,
            showSharingModal: createShareLink,
            showDetailsModal: showDetails,
            showRenameModal: renameAction,
            showMoveModal: moveAction,
            showCopyModal: copyAction,
            showCreateFolderModal: createFolder,
            showFileSharingModal: createShare,
            showCreateFileModal,
            showRevisionsModal,
            showReportAbuseModal: reportAbuseAction,
            createNewDocument,
            createNewSheet,
            getPublicLinkInfo,
        },
        // Modals
        modals: {
            previewModal,
            createFolderModal,
            createFileModal,
            fileSharingModal,
            sharingModal,
            detailsModal,
            filesDetailsModal,
            revisionsModal,
            reportAbuseModal,
            renameModal,
            moveItemsModal,
            copyModal,
        },
    };
};

export type FolderActions = ReturnType<typeof useFolderActions>['actions'];
export type FolderUploadFile = ReturnType<typeof useFolderActions>['uploadFile'];
export type FolderUploadFolder = ReturnType<typeof useFolderActions>['uploadFolder'];
