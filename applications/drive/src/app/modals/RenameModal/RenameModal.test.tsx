import { describe, expect, it } from 'vitest';

import NotificationsChildren from '@proton/components/containers/notifications/Children';
import { type FakeVolumeConfig, createFakeDriveVolume } from '@proton/drive/modules/testing';
import { createHappyDomPageDriver } from '@proton/drive/modules/testing/happyDomPageDriver';
import { Notifications, NotificationsText, RenameModal } from '@proton/drive/modules/testing/pageObjects';
import { renderWithDrive } from '@proton/drive/modules/testing/renderWithDrive';
import { useDrive } from '@proton/drive/sdk';

import { useRenameModal } from './index';

const driver = createHappyDomPageDriver();
const renameModal = new RenameModal(driver);
const notifications = new Notifications(driver);

// Same data as e2e rename-file.test.ts.
const file = { name: 'file.txt', content: { type: 'empty' } } as const;
const sameNameFile = { ...file, name: 'sameName.txt' };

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

/** Opens the modal on `file`, as the rename action of My files does. */
const openOnFile = async (config: FakeVolumeConfig) => {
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
    return drive;
};

describe('RenameModal', () => {
    // Same check as e2e rename-file.test.ts "is not allowed when empty".
    it('shows the error when the name is empty', async () => {
        const drive = await openOnFile({ file });
        const renamed: string[] = [];
        const renameNode = drive.renameNode;
        drive.renameNode = async (node, name) => {
            renamed.push(name);
            return renameNode(node, name);
        };

        await renameModal.fillName('');
        await renameModal.submit();

        await renameModal.waitForOpened();
        await renameModal.verifyErrorText('Name must not be empty');
        expect(renamed).toEqual([]);
    });

    // Part of e2e rename-file.test.ts "fails if the name already exists": the wording stays checked there.
    it('shows the error when the name already exists', async () => {
        await openOnFile({ file, sameNameFile });

        await renameModal.fillName(sameNameFile.name);
        await renameModal.submit();

        // The fake returns the backend's message: this checks it reaches the notification, e2e checks the wording.
        await notifications.verifyErrorText(NotificationsText.errorSameName);
    });
});
