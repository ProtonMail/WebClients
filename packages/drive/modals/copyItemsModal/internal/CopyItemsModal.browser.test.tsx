import { describe, expect, it } from 'vitest';

import { createFakeDriveVolume as createDrive, MoveCopyPickerProvider } from '../../../modules/testing';
import { CopyModal } from '../../../modules/testing/pageObjects';
import { renderWithDrive } from '../../../modules/testing/renderWithDrive';
import { createVitestBrowserPageDriver } from '../../../modules/testing/vitestBrowserPageDriver';
import { CopyItemsModalHost } from './CopyItemsModal.setup';

const driver = createVitestBrowserPageDriver();
const config = {
    docs: {
        name: 'Documents',
        children: {
            report: { name: 'Report.pdf', mime: 'application/pdf' },
            contracts: { name: 'Contracts', children: {} },
            receipts: { name: 'Receipts', children: {} },
            travel: { name: 'Travel', children: {} },
        },
    },
    photos: { name: 'Photos', children: {} },
    projects: { name: 'Projects', children: {} },
};

describe('CopyItemsModal', () => {
    it('copies into the source folder with a free name and closes', async () => {
        const picker = new CopyModal(driver);
        const { drive } = createDrive(config);
        renderWithDrive(
            <MoveCopyPickerProvider>
                <CopyItemsModalHost drive={drive} />
            </MoveCopyPickerProvider>,
            { drive }
        );
        await driver.root.getByText('Open').click();
        await picker.verifyOpenedIn('My files', 'Documents');
        await driver.expect.visible(picker.row('Contracts'));
        await picker.verifySubmitButtonState({ enabled: true });
        await picker.submit();
        await picker.waitForClosed();

        const names = [];
        for await (const node of drive.iterateFolderChildren('volume~docs')) {
            if (node.name.ok) {
                names.push(node.name.value);
            }
        }
        expect(names).toEqual(expect.arrayContaining(['Report.pdf', 'Report (1).pdf']));
    });

    it('refuses to copy into a view-only shared folder or its subfolders', async () => {
        const picker = new CopyModal(driver);
        const { drive } = createDrive({
            ...config,
            team: {
                name: 'Team',
                sharedWithMe: 'read',
                children: { archive: { name: 'Archive', children: {} } },
            },
        });
        renderWithDrive(
            <MoveCopyPickerProvider>
                <CopyItemsModalHost drive={drive} />
            </MoveCopyPickerProvider>,
            { drive }
        );
        await driver.root.getByText('Open').click();

        for (const path of [['Team'], ['Team', 'Archive']]) {
            await picker.openPath('Shared with me', path);
            await picker.verifyBlockedReason('This folder is view only');
            await picker.verifySubmitButtonState({ enabled: false });
            await picker.verifyCreateNewFolderDisabled();
        }
    });

    it('copies through the original tree when the rollout is disabled', async () => {
        const picker = new CopyModal(driver);
        const { drive } = createDrive(config);
        renderWithDrive(
            <MoveCopyPickerProvider enabled={false}>
                <CopyItemsModalHost drive={drive} />
            </MoveCopyPickerProvider>,
            { drive }
        );
        await driver.root.getByText('Open').click();
        await picker.submitInDirectoryTree('Projects', 'Make a copy');
        const names = [];
        for await (const node of drive.iterateFolderChildren('volume~projects')) {
            if (node.name.ok) {
                names.push(node.name.value);
            }
        }
        expect(names).toEqual(['Report.pdf']);
    });
});
