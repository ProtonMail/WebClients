import { describe, expect, it } from 'vitest';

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
    // Same check as e2e move-file.test.ts "Should succeed with multiple items".
    // Browser: the modal really closes and unmounts once the move is done. happy-dom only hides it.
    it('moves several items to the selected folder', async () => {
        const { drive, root, uidOf } = await createDrive({ target, file1, file2 });
        renderWithDrive(<MoveItemsModalHost nodeUids={[await uidOf(file1.name), await uidOf(file2.name)]} />, {
            drive,
        });

        await moveToTarget(driver, moveToFolderModal);

        // "Undo" is the button of the notification.
        await notifications.verifySuccessText(`2 items ${NotificationsText.successMove}`);
        expect([...(await childrenOf(drive, await uidOf(target.name))).keys()]).toEqual([file1.name, file2.name]);
        expect([...(await childrenOf(drive, root)).keys()]).toEqual([target.name]);
        await moveToFolderModal.waitForClosed();
    });
});
