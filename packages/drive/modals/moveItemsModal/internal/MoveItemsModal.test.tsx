import { describe, it } from 'vitest';

import { createHappyDomPageDriver } from '../../../modules/testing/happyDomPageDriver';
import { MoveToFolderModal, Notifications, NotificationsText } from '../../../modules/testing/pageObjects';
import { renderWithDrive } from '../../../modules/testing/renderWithDrive';
import { MoveItemsModalHost, createDrive, file1, moveToTarget, target } from './MoveItemsModal.setup';

const driver = createHappyDomPageDriver();
const moveToFolderModal = new MoveToFolderModal(driver);
const notifications = new Notifications(driver);

describe('MoveItemsModal', () => {
    // Same check as e2e move-file.test.ts "Should show an error when moving to a directory where file with same name exists".
    it('shows the error when the target already has an item with the same name', async () => {
        const { drive, uidOf } = await createDrive({ target: { ...target, children: { file1 } }, file1 });
        renderWithDrive(<MoveItemsModalHost nodeUids={[await uidOf(file1.name)]} />, { drive });

        await moveToTarget(driver, moveToFolderModal);

        // The fake returns the backend's message: this checks it reaches the notification, e2e checks the wording.
        await notifications.verifyErrorText(NotificationsText.errorSameNameMove);
    });
});
