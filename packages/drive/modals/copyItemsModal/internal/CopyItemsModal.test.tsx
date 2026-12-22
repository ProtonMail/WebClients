import { beforeAll, describe, it } from 'vitest';

import { MoveCopyPickerProvider, createFakeDriveVolume } from '../../../modules/testing';
import { createHappyDomPageDriver } from '../../../modules/testing/happyDomPageDriver';
import { CopyModal, Notifications } from '../../../modules/testing/pageObjects';
import { renderWithDrive } from '../../../modules/testing/renderWithDrive';
import { NodeType } from '../../../sdk';
import { CopyItemsModalHost } from './CopyItemsModal.setup';

const driver = createHappyDomPageDriver();
const picker = new CopyModal(driver);
const notifications = new Notifications(driver);

describe('CopyItemsModal', () => {
    beforeAll(() => {
        // happy-dom has no layout: the picker's virtual list needs a viewport to render its rows.
        Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, value: 800 });
        Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, value: 1024 });
        Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, value: 800 });
        Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 1024 });
    });

    it('copies no further item once cancelled', async () => {
        const { drive } = createFakeDriveVolume({
            docs: { name: 'Documents', children: { a: { name: 'a.txt' }, b: { name: 'b.txt' } } },
            projects: { name: 'Projects', children: {} },
        });
        const itemsToCopy = [
            { uid: 'volume~docs.a', name: 'a.txt', type: NodeType.File },
            { uid: 'volume~docs.b', name: 'b.txt', type: NodeType.File },
        ];
        const copyNodes = drive.copyNodes;
        drive.copyNodes = async function* (...args) {
            for await (const result of copyNodes(...args)) {
                if (result.uid === itemsToCopy[0].uid) {
                    await picker.cancelButton.click();
                }
                yield result;
            }
        };
        renderWithDrive(
            <MoveCopyPickerProvider>
                <CopyItemsModalHost drive={drive} itemsToCopy={itemsToCopy} />
            </MoveCopyPickerProvider>,
            { drive }
        );

        await driver.root.getByText('Open').click();
        await picker.openPath('My files', ['Projects']);
        await picker.submit();

        await notifications.verifySuccessText('"a.txt" copied');
    });
});
