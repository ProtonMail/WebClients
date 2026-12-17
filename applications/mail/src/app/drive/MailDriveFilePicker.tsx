import { useEffect } from 'react';

import { useFilePickerModal } from '@proton/drive/public/filePickerModal';

import type { ShowDriveFilePicker } from './MailDriveProvider';

interface MailDriveFilePickerProps {
    onReady: (show: ShowDriveFilePicker | undefined) => void;
}

/** Imports Drive's picker, so like `DriveStarter` it's only ever loaded lazily. Hands its opener to `onReady`. */
const MailDriveFilePicker = ({ onReady }: MailDriveFilePickerProps) => {
    const { filePickerModal, showFilePickerModal } = useFilePickerModal();

    useEffect(() => {
        onReady(showFilePickerModal);
        return () => {
            onReady(undefined);
        };
    }, [onReady, showFilePickerModal]);

    return filePickerModal;
};

export default MailDriveFilePicker;
