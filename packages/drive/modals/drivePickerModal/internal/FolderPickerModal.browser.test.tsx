import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import { FolderPickerModal } from '../../../modules/testing/pageObjects';
import { renderWithDrive } from '../../../modules/testing/renderWithDrive';
import { createVitestBrowserPageDriver } from '../../../modules/testing/vitestBrowserPageDriver';
import { createDrive } from './FilePickerModal.setup';
import { SaveHost } from './FolderPickerModal.setup';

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

describe('FolderPickerModal', () => {
    it('creates and picks a nested save destination on a small screen and reopens at the root', async () => {
        await page.viewport(390, 844);
        const picker = new FolderPickerModal(driver, { submit: 'Save here' });
        const { drive } = createDrive(config);
        const onPick = vi.fn();
        renderWithDrive(<SaveHost drive={drive} onPick={onPick} />, { drive });
        await driver.root.getByText('Open').click();
        await driver.expect.visible(picker.row('Documents'));
        await picker.openFolder('Documents');
        await driver.expect.visible(picker.row('Contracts'));
        await picker.createNewFolder('Invoices');
        await picker.verifySubmitButtonState({ enabled: true });
        await picker.submit();
        await picker.waitForClosed();

        expect(onPick).toHaveBeenCalledExactlyOnceWith(
            { uid: expect.any(String), name: 'Invoices' },
            expect.anything()
        );
        expect(await drive.getNode(onPick.mock.calls[0][0].uid)).toMatchObject({ parentUid: 'volume~docs' });
        await driver.root.getByText('Open').click();
        await driver.expect.visible(picker.row('Documents'));
        await picker.cancelButton.click();
        await picker.waitForClosed();
        expect(onPick).toHaveBeenCalledTimes(1);
    });
});
