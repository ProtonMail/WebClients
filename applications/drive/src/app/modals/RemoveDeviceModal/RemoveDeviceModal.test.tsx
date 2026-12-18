import { describe, expect, it } from 'vitest';

import { createFakeDriveVolume } from '@proton/drive/modules/testing';
import { createHappyDomPageDriver } from '@proton/drive/modules/testing/happyDomPageDriver';
import { RemoveDeviceModal } from '@proton/drive/modules/testing/pageObjects';
import { renderWithDrive } from '@proton/drive/modules/testing/renderWithDrive';

import { useRemoveDeviceModal } from './index';

const driver = createHappyDomPageDriver();
const removeDeviceModal = new RemoveDeviceModal(driver);

// Same device name as e2e computers.test.ts: quark names a device RootFolder by default.
const mac = { type: 'mac', synced: true, folders: {} } as const;
const deleteDeviceName = 'RootFolder';

function RemoveDeviceModalHost({ deviceUid }: { deviceUid: string }) {
    const { removeDeviceModal: modal, showRemoveDeviceModal } = useRemoveDeviceModal();
    return (
        <>
            <button onClick={() => showRemoveDeviceModal({ deviceUid })}>Open</button>
            {modal}
        </>
    );
}

describe('RemoveDeviceModal', () => {
    // Same check as e2e computers.test.ts "Verify modal text, and error messages".
    it('asks for the device name before removing it', async () => {
        const { drive } = createFakeDriveVolume({ mac });
        const removed: unknown[] = [];
        drive.deleteDevice = async (device) => {
            removed.push(device);
        };
        renderWithDrive(<RemoveDeviceModalHost deviceUid="device~mac" />, { drive });
        await driver.root.getByText('Open').click();

        await removeDeviceModal.waitForOpened();
        await removeDeviceModal.verifyDeviceDescription(deleteDeviceName);

        await removeDeviceModal.submit();
        await removeDeviceModal.verifyErrorMessage('This field is required');
        await removeDeviceModal.waitForOpened();

        await removeDeviceModal.enterDeviceName('incorrect');
        await removeDeviceModal.submit();
        await removeDeviceModal.verifyErrorMessage('Device name does not match');
        await removeDeviceModal.waitForOpened();
        expect(removed).toEqual([]);
    });
});
