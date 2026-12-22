import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { useCanUpdateBilling } from '@proton/account/userPermissions/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import { DRIVE_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import { getFitsInDriveSpace } from '@proton/shared/lib/user/storage';

const getDriveFullText = (showAdministratorWording: boolean, hasMultipleAttachments: boolean) => {
    if (hasMultipleAttachments) {
        if (showAdministratorWording) {
            return c('Error')
                .t`Not enough ${DRIVE_SHORT_APP_NAME} storage to save these attachments. Free up space in ${DRIVE_SHORT_APP_NAME} or contact your administrator to get more storage.`;
        }
        return c('Error')
            .t`Not enough ${DRIVE_SHORT_APP_NAME} storage to save these attachments. Free up space in ${DRIVE_SHORT_APP_NAME} and try again.`;
    }
    if (showAdministratorWording) {
        return c('Error')
            .t`Not enough ${DRIVE_SHORT_APP_NAME} storage to save this attachment. Free up space in ${DRIVE_SHORT_APP_NAME} or contact your administrator to get more storage.`;
    }
    return c('Error')
        .t`Not enough ${DRIVE_SHORT_APP_NAME} storage to save this attachment. Free up space in ${DRIVE_SHORT_APP_NAME} and try again.`;
};

/**
 * `hasDriveRoom` tells whether an attachment fits in the user's free Drive storage. `showDriveFullError` shows the
 * "not enough Drive storage" error, for an attachment that doesn't fit or a save Drive refused for space, worded
 * for several attachments when a Save all of more than one file hit it.
 */
export const useDriveRoomCheck = () => {
    const [user] = useUser();
    const [canUpdateBilling, loadingCanUpdateBilling] = useCanUpdateBilling();
    const { createNotification } = useNotifications();

    // While permissions load, the plain wording avoids telling an account owner to ask an administrator
    const showAdministratorWording = !canUpdateBilling && !loadingCanUpdateBilling;

    const showDriveFullError = ({ hasMultipleAttachments = false }: { hasMultipleAttachments?: boolean } = {}) => {
        createNotification({
            text: getDriveFullText(showAdministratorWording, hasMultipleAttachments),
            type: 'error',
        });
    };

    const hasDriveRoom = (size: number) => {
        return getFitsInDriveSpace(user, size);
    };

    return { hasDriveRoom, showDriveFullError };
};
