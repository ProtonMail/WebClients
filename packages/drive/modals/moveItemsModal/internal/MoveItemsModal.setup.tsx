import type { NodeOrUid } from '@protontech/drive-sdk';

import NotificationsChildren from '@proton/components/containers/notifications/Children';

import { type FakeDriveClient, type FakeVolumeConfig, createFakeDriveVolume } from '../../../modules/testing';
import type { MoveToFolderModal, PageDriver } from '../../../modules/testing/pageObjects';
import { useMoveItemsModal } from './MoveItemsModal';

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

export function MoveItemsModalHost({ nodeUids }: { nodeUids: string[] }) {
    const { moveItemsModal, showMoveItemsModal } = useMoveItemsModal();
    return (
        <>
            <button onClick={() => showMoveItemsModal({ nodeUids })}>Open</button>
            {moveItemsModal}
            <NotificationsChildren />
        </>
    );
}

export const moveToTarget = async (driver: PageDriver, moveToFolderModal: MoveToFolderModal) => {
    await driver.root.getByText('Open').click();
    await moveToFolderModal.selectFolder(target.name);
    await moveToFolderModal.submit();
};
