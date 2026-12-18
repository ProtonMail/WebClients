import { describe, expect, it } from 'vitest';

import { createFakeDriveVolume } from '@proton/drive/modules/testing';
import { createHappyDomPageDriver } from '@proton/drive/modules/testing/happyDomPageDriver';
import { RenameModal } from '@proton/drive/modules/testing/pageObjects';
import { renderWithDrive } from '@proton/drive/modules/testing/renderWithDrive';

import { useRenameDeviceModal } from './index';

const driver = createHappyDomPageDriver();
const renameModal = new RenameModal(driver);

const mac = { type: 'mac', name: 'My Mac', synced: true, folders: {} } as const;

function RenameDeviceModalHost({ deviceUid }: { deviceUid: string }) {
    const { renameDeviceModal, showRenameDeviceModal } = useRenameDeviceModal();
    return (
        <>
            <button onClick={() => showRenameDeviceModal({ deviceUid })}>Open</button>
            {renameDeviceModal}
        </>
    );
}

/** Opens the modal on the computer, as the rename action of its context menu does. */
const openOnDevice = async () => {
    const { drive } = createFakeDriveVolume({ mac });
    renderWithDrive(<RenameDeviceModalHost deviceUid="device~mac" />, { drive });
    await driver.root.getByText('Open').click();
    await renameModal.waitForOpened();
    return drive;
};

describe('RenameDeviceModal', () => {
    // Same check as e2e rename-devices.test.ts "Shouldn't allow same name".
    it('does not rename a device to its current name', async () => {
        await openOnDevice();

        // Both names are empty until the device loads, which also disables the button.
        await renameModal.verifyDeviceName(mac.name);
        await renameModal.verifySubmitButtonState({ enabled: false });
    });

    // Same check as e2e rename-devices.test.ts "Shouldn't allow empty name".
    it('does not rename a device to an empty name', async () => {
        const drive = await openOnDevice();
        const renamed: string[] = [];
        const renameDevice = drive.renameDevice;
        drive.renameDevice = async (device, name) => {
            renamed.push(name);
            return renameDevice(device, name);
        };

        await renameModal.fillDeviceName('');
        await renameModal.submit();

        await renameModal.waitForOpened();
        await renameModal.verifyDeviceErrorText('This field is required');
        expect(renamed).toEqual([]);
    });
});
