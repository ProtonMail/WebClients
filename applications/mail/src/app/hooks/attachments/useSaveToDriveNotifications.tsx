import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import useAppLink from '@proton/components/components/link/useAppLink';
import { getDriveNodePath } from '@proton/drive/public/nodes';
import { IcLockCheckFilled } from '@proton/icons/icons/IcLockCheckFilled';
import { APPS, DRIVE_APP_NAME } from '@proton/shared/lib/constants';

import SaveToDriveFailedNotification from '../../components/notifications/SaveToDriveFailedNotification';
import SavedFilesToDriveNotification from '../../components/notifications/SavedFilesToDriveNotification';
import SavedToDriveNotification from '../../components/notifications/SavedToDriveNotification';
import { getShownFileName } from '../../components/notifications/saveToDriveFileName';

export interface SavedDriveFile {
    name: string;
    nodeUid: string;
}

/** The messages a save to Drive ends with. */
export const useSaveToDriveNotifications = () => {
    const { createNotification, hideNotification } = useNotifications();
    // Here rather than in the message: notifications render outside Mail's router, which useAppLink needs
    const appLink = useAppLink();

    const showSaved = ({ name, nodeUid }: SavedDriveFile) => {
        createNotification({
            type: 'success',
            text: (
                <SavedToDriveNotification
                    fileName={name}
                    onOpenInDrive={() => appLink(getDriveNodePath(nodeUid), APPS.PROTONDRIVE, true)}
                />
            ),
            icon: IcLockCheckFilled,
        });
    };

    /** The file's own message for one, one counting message for several, none for none. */
    const showSavedFiles = (savedFiles: SavedDriveFile[]) => {
        if (savedFiles.length === 1) {
            showSaved(savedFiles[0]);
            return;
        }
        if (savedFiles.length > 1) {
            createNotification({
                type: 'success',
                text: (
                    <SavedFilesToDriveNotification
                        savedFileCount={savedFiles.length}
                        onOpenDrive={() => appLink('/', APPS.PROTONDRIVE, true)}
                    />
                ),
                icon: IcLockCheckFilled,
            });
        }
    };

    const showCannotBeSaved = (attachmentName: string | undefined) => {
        const shownFileName = getShownFileName(attachmentName);
        // An element, not a string: the container renders string text as HTML, and the name is the sender's
        createNotification({
            text: (
                <span>
                    {shownFileName
                        ? c('Error').t`“${shownFileName}” can't be saved to ${DRIVE_APP_NAME}.`
                        : c('Error').t`This attachment can't be saved to ${DRIVE_APP_NAME}.`}
                </span>
            ),
            type: 'error',
        });
    };

    /** Shows the error message whose Try again runs `retry`, and returns its ID so a later save can close it. */
    const showCouldntSave = (attachmentName: string | undefined, retry: () => Promise<void>, explanation?: string) => {
        return createNotification({
            text: (
                <SaveToDriveFailedNotification
                    fileName={attachmentName}
                    sentence={explanation || c('Error').t`We hit a snag while encrypting your file.`}
                    onRetry={() => {
                        void retry();
                    }}
                />
            ),
            type: 'error',
        });
    };

    return { showSaved, showSavedFiles, showCannotBeSaved, showCouldntSave, hideCouldntSave: hideNotification };
};
