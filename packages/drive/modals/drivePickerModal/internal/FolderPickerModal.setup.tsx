import type { DrivePickerClient } from '../../../internal/DrivePickerClient';
import { useDrivePickerModal } from './FilePickerModal';
import type { FolderPickerModalOptions } from './types';

export function SaveHost(options: FolderPickerModalOptions & { drive: DrivePickerClient }) {
    const { drivePickerModal, showDrivePickerModal } = useDrivePickerModal();
    return (
        <>
            <button onClick={() => showDrivePickerModal({ mode: 'folder', ...options })}>Open</button>
            {drivePickerModal}
        </>
    );
}
