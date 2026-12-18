import { describe, expect, it } from 'vitest';

import { createHappyDomPageDriver } from '@proton/drive/modules/testing/happyDomPageDriver';
import { Notifications, NotificationsText, RenameModal } from '@proton/drive/modules/testing/pageObjects';

import { file, openOnFile, sameNameFile } from './RenameModal.setup';

const driver = createHappyDomPageDriver();
const renameModal = new RenameModal(driver);
const notifications = new Notifications(driver);

describe('RenameModal', () => {
    // Same check as e2e rename-file.test.ts "is not allowed when empty".
    it('shows the error when the name is empty', async () => {
        const { drive } = await openOnFile(driver, renameModal, { file });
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
        await openOnFile(driver, renameModal, { file, sameNameFile });

        await renameModal.fillName(sameNameFile.name);
        await renameModal.submit();

        // The fake returns the backend's message: this checks it reaches the notification, e2e checks the wording.
        await notifications.verifyErrorText(NotificationsText.errorSameName);
    });
});
