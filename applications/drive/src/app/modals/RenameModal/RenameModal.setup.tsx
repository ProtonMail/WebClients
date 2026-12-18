import NotificationsChildren from '@proton/components/containers/notifications/Children';
import { type FakeVolumeConfig, createFakeDriveVolume } from '@proton/drive/modules/testing';
import type { PageDriver, RenameModal } from '@proton/drive/modules/testing/pageObjects';
import { renderWithDrive } from '@proton/drive/modules/testing/renderWithDrive';
import { useDrive } from '@proton/drive/sdk';

import { useRenameModal } from './index';

// Same data as e2e rename-file.test.ts.
export const file = { name: 'file.txt', content: { type: 'empty' } } as const;
export const sameNameFile = { ...file, name: 'sameName.txt' };

function RenameModalHost({ nodeUid }: { nodeUid: string }) {
    // As the app shell: useDrive wires the notifications that SDK errors show.
    useDrive();
    const { renameModal: modal, showRenameModal } = useRenameModal();
    return (
        <>
            <button onClick={() => showRenameModal({ nodeUid })}>Open</button>
            {modal}
            <NotificationsChildren />
        </>
    );
}

/** Opens the modal on `file`, as the rename action of My files does. Returns the fake client and the file's uid. */
export const openOnFile = async (driver: PageDriver, renameModal: RenameModal, config: FakeVolumeConfig) => {
    const { drive, root } = createFakeDriveVolume(config);
    let nodeUid = '';
    for await (const node of drive.iterateFolderChildren(root)) {
        if (node.name.ok && node.name.value === file.name) {
            nodeUid = node.uid;
        }
    }
    renderWithDrive(<RenameModalHost nodeUid={nodeUid} />, { drive });
    await driver.root.getByText('Open').click();
    await renameModal.waitForOpened();
    return { drive, nodeUid };
};
