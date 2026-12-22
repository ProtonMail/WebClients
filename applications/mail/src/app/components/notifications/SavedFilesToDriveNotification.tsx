import { c, msgid } from 'ttag';

import type { CustomNotificationProps } from '@proton/app-context/notifications/interfaces';
import NotificationButton from '@proton/components/containers/notifications/NotificationButton';
import { DRIVE_APP_NAME, DRIVE_SHORT_APP_NAME } from '@proton/shared/lib/constants';

interface Props extends CustomNotificationProps {
    savedFileCount: number;
    onOpenDrive: () => void;
}

const SavedFilesToDriveNotification = ({ savedFileCount, onOpenDrive, onClose }: Props) => {
    return (
        <>
            <span>
                {
                    // translator: number of files saved to Drive together, always more than 1
                    c('Success').ngettext(
                        msgid`${savedFileCount} file saved securely to ${DRIVE_APP_NAME}`,
                        `${savedFileCount} files saved securely to ${DRIVE_APP_NAME}`,
                        savedFileCount
                    )
                }
            </span>
            <NotificationButton
                onClick={() => {
                    onOpenDrive();
                    onClose?.();
                }}
            >{c('Action: saved to Drive message').t`Open ${DRIVE_SHORT_APP_NAME}`}</NotificationButton>
        </>
    );
};

export default SavedFilesToDriveNotification;
