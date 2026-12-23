import { c } from 'ttag';

import type { CustomNotificationProps } from '@proton/app-context/notifications/interfaces';
import NotificationButton from '@proton/components/containers/notifications/NotificationButton';
import { DRIVE_APP_NAME } from '@proton/shared/lib/constants';

import { getShownFileName } from './saveToDriveFileName';

interface Props extends CustomNotificationProps {
    /** The name the file was saved under in Drive. */
    fileName: string;
    onOpenInDrive: () => void;
}

const SavedToDriveNotification = ({ fileName, onOpenInDrive, onClose }: Props) => {
    const shownFileName = getShownFileName(fileName);

    return (
        <>
            <span>
                {shownFileName
                    ? c('Success').t`“${shownFileName}” saved securely to ${DRIVE_APP_NAME}`
                    : c('Success').t`File saved securely to ${DRIVE_APP_NAME}`}
            </span>
            <NotificationButton
                onClick={() => {
                    onOpenInDrive();
                    onClose?.();
                }}
            >{c('Action: saved to Drive message').t`Open file`}</NotificationButton>
        </>
    );
};

export default SavedToDriveNotification;
