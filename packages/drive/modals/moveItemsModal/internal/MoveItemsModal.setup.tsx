import { useEffect } from 'react';

import type { NodeOrUid } from '@protontech/drive-sdk';
import { create } from 'zustand';

import NotificationsChildren from '@proton/components/containers/notifications/Children';

import { useMoveItemsModal } from '..';
import { BusDriverEventName, getBusDriver } from '../../../modules/busDriver';
import {
    MoveCopyPickerProvider,
    type FakeDriveClient,
    type FakeVolumeConfig,
    createFakeDriveVolume,
} from '../../../modules/testing';
import type { MoveToFolderModal, PageDriver } from '../../../modules/testing/pageObjects';

export const target = { name: 'Target folder', children: {} };
export const file1 = { name: 'file1.txt' };
export const file2 = { name: 'file2.txt' };

/** The children of `parent`, by name. */
export const childrenOf = async (drive: FakeDriveClient, parent: NodeOrUid) => {
    const children = new Map<string, string>();
    for await (const node of drive.iterateFolderChildren(parent)) {
        children.set(node.name.ok ? node.name.value : '', node.uid);
    }
    return children;
};

/** A volume with `config` in My files, its root, and the UIDs of its top-level items by name. */
export const createDrive = async (config: FakeVolumeConfig) => {
    const { drive, root } = createFakeDriveVolume(config);
    const uidOf = async (name: string) => {
        const uid = (await childrenOf(drive, root)).get(name);
        if (!uid) {
            throw new Error(`No "${name}" in My files`);
        }
        return uid;
    };
    return { drive, root, uidOf };
};

type HostProps = {
    drive: FakeDriveClient;
    nodeUids: string[];
    onMoved?: () => void;
    /** As the Drive folder view, stop rendering the modal while this folder is empty: its items are `nodeUids`. */
    folderUid?: string;
};

export function MoveItemsModalHost({ enabled, ...props }: HostProps & { enabled?: boolean }) {
    return (
        <MoveCopyPickerProvider enabled={enabled}>
            <Host {...props} />
        </MoveCopyPickerProvider>
    );
}

// A store, as the folder view's: the host renders without the modal before the move ends. React state renders later.
const useFolder = create(() => ({ isEmpty: false }));

function Host({ drive, nodeUids, onMoved, folderUid }: HostProps) {
    const { moveItemsModal, showMoveItemsModal } = useMoveItemsModal();
    const isEmpty = useFolder((state) => state.isEmpty);
    useEffect(() => {
        if (folderUid) {
            useFolder.setState({ isEmpty: false });
            return getBusDriver().subscribe(BusDriverEventName.MOVED_NODES, async ({ items }) =>
                useFolder.setState({ isEmpty: items.every(({ parentUid }) => parentUid !== folderUid) })
            );
        }
    }, [folderUid]);
    return (
        <>
            {isEmpty ? (
                <p>Empty folder</p>
            ) : (
                <>
                    <button onClick={() => showMoveItemsModal({ drive, nodeUids, onMoved })}>Open</button>
                    {moveItemsModal}
                </>
            )}
            <NotificationsChildren />
        </>
    );
}

export const moveToTarget = async (driver: PageDriver, moveToFolderModal: MoveToFolderModal) => {
    await driver.root.getByText('Open').click();
    await moveToFolderModal.selectFolder(target.name);
    await moveToFolderModal.submit();
};
