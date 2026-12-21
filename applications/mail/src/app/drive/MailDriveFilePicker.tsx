import { useEffect } from 'react';

import { useDrivePickerModal } from '@proton/drive/public/drivePickerModal';

import type { ShowDriveFilePicker } from './MailDriveProvider';

interface MailDriveFilePickerProps {
    onReady: (show: ShowDriveFilePicker | undefined) => void;
}

/** Imports Drive's picker, so like `DriveStarter` it's only ever loaded lazily. Hands its opener to `onReady`. */
const MailDriveFilePicker = ({ onReady }: MailDriveFilePickerProps) => {
    const { drivePickerModal, showDrivePickerModal } = useDrivePickerModal();

    useEffect(() => {
        onReady(showDrivePickerModal);
        return () => {
            onReady(undefined);
        };
    }, [onReady, showDrivePickerModal]);

    return drivePickerModal;
};

export default MailDriveFilePicker;
