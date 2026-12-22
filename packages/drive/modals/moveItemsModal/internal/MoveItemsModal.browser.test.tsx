import { describe, expect, it, vi } from 'vitest';

import { createFakeDriveVolume } from '../../../modules/testing';
import { MoveToFolderModal, Notifications, NotificationsText } from '../../../modules/testing/pageObjects';
import { renderWithDrive } from '../../../modules/testing/renderWithDrive';
import { createVitestBrowserPageDriver } from '../../../modules/testing/vitestBrowserPageDriver';
import {
    MoveItemsModalHost,
    childrenOf,
    createDrive,
    file1,
    file2,
    moveToTarget,
    target,
} from './MoveItemsModal.setup';

const driver = createVitestBrowserPageDriver();
const moveToFolderModal = new MoveToFolderModal(driver);
const notifications = new Notifications(driver);

describe('MoveItemsModal', () => {
    it('moves through the original tree when the rollout is disabled', async () => {
        const { drive, uidOf } = await createDrive({ target, file1 });
        renderWithDrive(<MoveItemsModalHost drive={drive} enabled={false} nodeUids={[await uidOf(file1.name)]} />, {
            drive,
        });
        await driver.root.getByText('Open').click();
        await moveToFolderModal.submitInDirectoryTree(target.name, 'Move');
        expect([...(await childrenOf(drive, await uidOf(target.name))).keys()]).toEqual([file1.name]);
    });

    it('keeps a move from a shared folder inside that share', async () => {
        const { drive } = createFakeDriveVolume({
            team: {
                name: 'Team',
                sharedWithMe: 'read_write',
                children: { report: { name: file1.name }, archive: { name: 'Archive', children: {} } },
            },
            other: { name: 'Other team', sharedWithMe: 'read_write', children: {} },
        });
        renderWithDrive(<MoveItemsModalHost drive={drive} nodeUids={['volume~team.report']} />, { drive });
        await driver.root.getByText('Open').click();
        await moveToFolderModal.verifyOpenedIn('Shared with me', 'Team');
        await moveToFolderModal.verifyLocations([]);
        await moveToFolderModal.verifyBlockedReason('Already in this folder');

        await moveToFolderModal.selectFolderUnder('Other team');
        await moveToFolderModal.verifyBlockedReason("Can't move to another location");
        await moveToFolderModal.verifySubmitButtonState({ enabled: false });

        await moveToFolderModal.selectFolderUnder('Team', 'Archive');
        await moveToFolderModal.submit();
        await moveToFolderModal.waitForClosed();

        expect([...(await childrenOf(drive, 'volume~team.archive')).keys()]).toEqual([file1.name]);
    });

    // Same check as e2e move-file.test.ts "Should succeed with multiple items".
    // Browser: the modal really closes and unmounts once the move is done. happy-dom only hides it.
    it('moves several items to the selected folder', async () => {
        const { drive, root, uidOf } = await createDrive({ target, file1, file2 });
        renderWithDrive(
            <MoveItemsModalHost drive={drive} nodeUids={[await uidOf(file1.name), await uidOf(file2.name)]} />,
            {
                drive,
            }
        );

        await moveToTarget(driver, moveToFolderModal);

        // "Undo" is the button of the notification.
        await notifications.verifySuccessText(`2 items ${NotificationsText.successMove}`);
        expect([...(await childrenOf(drive, await uidOf(target.name))).keys()]).toEqual([file1.name, file2.name]);
        expect([...(await childrenOf(drive, root)).keys()]).toEqual([target.name]);
        await moveToFolderModal.waitForClosed();
    });

    // Browser: the picker is opened again. happy-dom never unmounts a closed modal.
    it('stays closed when its folder is empty after the move, then has an item again', async () => {
        const { drive, root, uidOf } = await createDrive({ target, file1 });
        renderWithDrive(
            <MoveItemsModalHost drive={drive} nodeUids={[await uidOf(file1.name)]} folderUid={root.uid} />,
            { drive }
        );
        await moveToTarget(driver, moveToFolderModal);
        await driver.expect.visible(driver.root.getByText('Empty folder'));
        const loadRoot = vi.spyOn(drive, 'getMyFilesRootFolder');

        await notifications.clickUndo();

        await driver.expect.visible(driver.root.getByText('Open', { exact: true }));
        await moveToFolderModal.waitForClosed();
        // Not even mounted closed, where it would load the folder again.
        expect(loadRoot).not.toHaveBeenCalled();

        await driver.root.getByText('Open').click();
        await moveToFolderModal.verifyOpenedIn('My files');
        await moveToFolderModal.cancelButton.click();
        await moveToFolderModal.waitForClosed();
    });

    // Browser: as above.
    it('keeps a picker opened after a cancelled move when that move ends', async () => {
        const { drive, uidOf } = await createDrive({ target, file1 });
        const { promise: released, resolve: release } = Promise.withResolvers<void>();
        const moveNodes = drive.moveNodes;
        drive.moveNodes = async function* (...args) {
            await released;
            yield* moveNodes(...args);
        };
        const onMoved = vi.fn();
        renderWithDrive(<MoveItemsModalHost drive={drive} nodeUids={[await uidOf(file1.name)]} onMoved={onMoved} />, {
            drive,
        });
        await moveToTarget(driver, moveToFolderModal);
        await moveToFolderModal.cancelButton.click();
        await moveToFolderModal.waitForClosed();

        await driver.root.getByText('Open').click();
        await moveToFolderModal.verifyOpenedIn('My files');
        release();
        await vi.waitFor(() => expect(onMoved).toHaveBeenCalled(), 5000);
        // Still usable: a picker the old move had closed could not open a folder.
        await moveToFolderModal.selectFolder(target.name);
        await moveToFolderModal.cancelButton.click();
        await moveToFolderModal.waitForClosed();
    });
});
