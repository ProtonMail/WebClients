import { beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';

import { sendErrorReport } from '../../../legacy/errorHandling';
import { setNotificationsManager } from '../../../modules/notifications';
import { createHappyDomPageDriver } from '../../../modules/testing/happyDomPageDriver';
import { MoveToFolderModal, Notifications, NotificationsText } from '../../../modules/testing/pageObjects';
import { renderWithDrive } from '../../../modules/testing/renderWithDrive';
import { MoveItemsModalHost, createDrive, file1, file2, moveToTarget, target } from './MoveItemsModal.setup';

vi.mock('../../../legacy/errorHandling', async () => ({
    ...(await vi.importActual('../../../legacy/errorHandling')),
    sendErrorReport: vi.fn(),
}));

const driver = createHappyDomPageDriver();
const moveToFolderModal = new MoveToFolderModal(driver);
const notifications = new Notifications(driver);

describe('MoveItemsModal', () => {
    beforeAll(() => {
        // happy-dom has no layout: the picker's virtual list needs a viewport to render its rows.
        Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, value: 800 });
        Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, value: 1024 });
        Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, value: 800 });
        Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 1024 });
    });

    // Same check as e2e move-file.test.ts "Should show an error when moving to a directory where file with same name exists".
    it('shows the error when the target already has an item with the same name', async () => {
        const { drive, uidOf } = await createDrive({ target: { ...target, children: { file1 } }, file1 });
        renderWithDrive(<MoveItemsModalHost drive={drive} nodeUids={[await uidOf(file1.name)]} />, { drive });

        await moveToTarget(driver, moveToFolderModal);

        // The fake returns the backend's message: this checks it reaches the notification, e2e checks the wording.
        await notifications.verifyErrorText(NotificationsText.errorSameNameMove);
    });

    it('stays open with a single error when the move fails', async () => {
        const createNotification = vi.fn();
        setNotificationsManager({ createNotification } as never);
        onTestFinished(() => setNotificationsManager(null));
        const { drive, uidOf } = await createDrive({ target, file1 });
        drive.moveNodes = () => {
            throw new Error('Network down');
        };
        const onMoved = vi.fn();
        renderWithDrive(<MoveItemsModalHost drive={drive} nodeUids={[await uidOf(file1.name)]} onMoved={onMoved} />, {
            drive,
        });

        await moveToTarget(driver, moveToFolderModal);

        await vi.waitFor(() => expect(createNotification).toHaveBeenCalled());
        await moveToFolderModal.verifySubmitButtonState({ enabled: true });
        expect(createNotification.mock.calls).toEqual([[{ type: 'error', text: 'An error occurred', preWrap: true }]]);
        expect(onMoved).not.toHaveBeenCalled();
    });

    it('reports an error thrown by onMoved and closes', async () => {
        const { drive, uidOf } = await createDrive({ target, file1 });
        const error = new Error('Host failed');
        const onMoved = vi.fn(() => {
            throw error;
        });
        renderWithDrive(<MoveItemsModalHost drive={drive} nodeUids={[await uidOf(file1.name)]} onMoved={onMoved} />, {
            drive,
        });

        await moveToTarget(driver, moveToFolderModal);
        await moveToFolderModal.waitForClosed();

        await notifications.verifySuccessText(`"${file1.name}" ${NotificationsText.successMove}`);
        expect(sendErrorReport).toHaveBeenCalledWith(error);
    });

    it('moves no further item once cancelled', async () => {
        const { drive, uidOf } = await createDrive({ target, file1, file2 });
        const [uid1, uid2] = [await uidOf(file1.name), await uidOf(file2.name)];
        const moveNodes = drive.moveNodes;
        drive.moveNodes = async function* (...args) {
            for await (const result of moveNodes(...args)) {
                if (result.uid === uid1) {
                    await moveToFolderModal.cancelButton.click();
                }
                yield result;
            }
        };
        renderWithDrive(<MoveItemsModalHost drive={drive} nodeUids={[uid1, uid2]} />, { drive });

        await moveToTarget(driver, moveToFolderModal);

        await notifications.verifySuccessText(`"${file1.name}" ${NotificationsText.successMove}`);
    });
});
