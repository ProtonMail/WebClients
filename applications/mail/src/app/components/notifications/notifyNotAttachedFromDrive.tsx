import type { CreateNotificationOptions } from '@proton/app-context/notifications/interfaces';

import type { NotAttachedResult } from '../../helpers/attachment/pickedDriveFileResults';
import AttachFromDriveFailedNotification from './AttachFromDriveFailedNotification';

type CreateNotification = (options: CreateNotificationOptions) => void;

/** Shows one message naming every Drive file that wasn't attached, or nothing when every file was. */
export const notifyNotAttachedFromDrive = (
    createNotification: CreateNotification,
    notAttached: NotAttachedResult[]
) => {
    if (!notAttached.length) {
        return;
    }
    const [firstNotAttached] = notAttached;
    createNotification({
        type: 'error',
        text: (
            <AttachFromDriveFailedNotification
                fileNames={notAttached.map(({ picked }) => picked.name)}
                driveMessage={firstNotAttached.status === 'failed' ? firstNotAttached.driveMessage : undefined}
                tooBigToAttach={firstNotAttached.status === 'tooBig'}
            />
        ),
    });
};
