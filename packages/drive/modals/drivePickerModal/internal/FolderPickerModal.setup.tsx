import { useDrivePickerModal } from './FilePickerModal';
import type { FolderPickerModalOptions } from './types';

export function SaveHost(options: FolderPickerModalOptions) {
    const { drivePickerModal, showDrivePickerModal } = useDrivePickerModal();
    return (
        <>
            <button onClick={() => showDrivePickerModal({ mode: 'folder', ...options })}>Open</button>
            {drivePickerModal}
        </>
    );
}
