import { type FakeVolumeConfig, createFakeDriveVolume } from '@proton/drive/modules/testing';
import type { CreateFileModal, PageDriver } from '@proton/drive/modules/testing/pageObjects';
import { renderWithDrive } from '@proton/drive/modules/testing/renderWithDrive';

import { ActiveShareProvider } from '../../legacy/hooks/drive/useActiveShare';
import { EmptyFileConfirmModal } from '../../sections/transferManager/connectedComponents/EmptyFileConfirmModal';
import { useCreateFileModal } from './index';

// My files of the fake volume, as the app's active folder there.
const myFiles = { volumeId: 'volume', shareId: 'share', linkId: 'root' };

function CreateFileModalHost() {
    const { createFileModal, showCreateFileModal } = useCreateFileModal();
    return (
        <>
            <button onClick={() => showCreateFileModal({})}>Open</button>
            {createFileModal}
            {/* As the app shell (TransferManager): asks before uploading the new file, which is empty. */}
            <EmptyFileConfirmModal />
        </>
    );
}

/** Opens the modal in My files, as its button in the folder toolbar does. Returns the fake volume. */
export const openInMyFiles = async (driver: PageDriver, createFileModal: CreateFileModal, config: FakeVolumeConfig) => {
    const volume = createFakeDriveVolume(config);
    renderWithDrive(
        <ActiveShareProvider defaultShareRoot={myFiles}>
            <CreateFileModalHost />
        </ActiveShareProvider>,
        { drive: volume.drive }
    );
    await driver.root.getByText('Open').click();
    await createFileModal.waitForOpened();
    return volume;
};

/** The names in My files of the fake volume, once `expected` is there: the upload runs after the modal closes. */
export const waitForFileNames = async ({ drive, root }: ReturnType<typeof createFakeDriveVolume>, expected: string) =>
    vi.waitFor(async () => {
        const names = (await Array.fromAsync(drive.iterateFolderChildren(root))).map((node) =>
            node.name.ok ? node.name.value : ''
        );
        if (!names.includes(expected)) {
            throw new Error(`${expected} is not in My files: ${names.join(', ')}`);
        }
        return names;
    });
