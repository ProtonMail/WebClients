import { useCallback, useEffect, useState } from 'react';

import { MemberRole, NodeType } from '@protontech/drive-sdk';
import { c } from 'ttag';

import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';

import type { DirectoryTreeItem } from '../../../components/DirectoryTree/DirectoryTree';
import type { DrivePickerClient } from '../../../internal/DrivePickerClient';
import { handleSdkError } from '../../../legacy/errorHandling';
import { directoryTreeFactory, getNodeUidFromTreeItemId } from '../../../modules/directoryTree';
import type { ProtonDriveClient } from '../../../sdk';
import { useCreateFolderModal } from '../../createFolderModal';
import { useCopyItems } from './useCopyItems';

/**
 * Creates isolated directory tree state for this modal.
 * Each modal instance maintains its own tree state independent of other sections.
 */
const useCopyModalDirectoryTree = directoryTreeFactory();

type CopyModalItem = {
    uid: string;
    parentUid?: string;
    name: string;
    type: NodeType;
};

export type CopyItemsModalInnerProps = {
    drive: DrivePickerClient & Pick<ProtonDriveClient, 'copyNodes' | 'getAvailableName' | 'trashNodes'>;
    itemsToCopy: CopyModalItem[];
};

export type UseCopyItemsModalStateProps = ModalStateProps & CopyItemsModalInnerProps;

export const useCopyItemsModalState = ({ drive, itemsToCopy, onClose, ...modalProps }: UseCopyItemsModalStateProps) => {
    const { initializeTree, get, toggleExpand, treeRoots, addNode } = useCopyModalDirectoryTree('copyItemsModal', {
        onlyFolders: true,
        loadPermissions: true,
    });
    const [isLoading, setIsLoading] = useState(true);
    const [isCopying, setIsCopying] = useState(false);
    const copyItems = useCopyItems(drive);
    const { createFolderModal, showCreateFolderModal } = useCreateFolderModal();

    useEffect(() => {
        setIsLoading(true);

        initializeTree()
            .then(() => setIsLoading(false))
            .catch(handleSdkError);
    }, [initializeTree]);

    const [copyTargetTreeId, setCopyTargetTreeId] = useState<string>();
    const copyTargetUid = copyTargetTreeId ? getNodeUidFromTreeItemId(copyTargetTreeId) : undefined;
    const targetIsWritable = copyTargetUid
        ? [MemberRole.Admin, MemberRole.Editor].includes(get(copyTargetUid)?.highestEffectiveRole ?? MemberRole.Viewer)
        : undefined;

    const handleSelect = useCallback((treeItemId: string, targetItem: DirectoryTreeItem) => {
        // Make sure we always move files to a real folder (e.g. My files, any subfolder, a device folder) and not a
        // synthetic folder (e.g. "Shared with me" or "Devices"):
        if ([NodeType.Folder, 'files-root'].includes(targetItem.type)) {
            setCopyTargetTreeId(treeItemId);
        }
    }, []);

    const handleCopy = () => {
        if (!copyTargetUid) {
            return;
        }

        setIsCopying(true);
        copyItems(itemsToCopy, copyTargetUid)
            .then(onClose)
            .catch((e) =>
                handleSdkError(e, {
                    extra: { itemsToCopy: itemsToCopy.map((item) => item.uid), target: copyTargetTreeId },
                })
            )
            .finally(() => setIsCopying(false));
    };

    const handleCreateFolder = () => {
        showCreateFolderModal({
            parentFolderUid: copyTargetUid,
            onSuccess: ({ uid, name }) =>
                uid && copyTargetUid
                    ? addNode(uid, copyTargetUid, name)
                    : console.error('Missing data for new folder in copy modal'),
        });
    };

    const errorMessage = targetIsWritable ? null : c('Info').t`You don't have permission to copy files to this folder.`;

    return {
        isLoading,
        isCopying,
        treeRoots,
        toggleExpand,
        copyTargetTreeId,
        handleSelect,
        copyTargetUid,
        errorMessage,
        onCopy: handleCopy,
        onCreateFolder: handleCreateFolder,
        createFolderModal,
        onClose,
        ...modalProps,
    };
};
