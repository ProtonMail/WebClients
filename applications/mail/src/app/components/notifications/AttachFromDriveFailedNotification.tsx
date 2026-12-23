import { c, msgid } from 'ttag';

import type { CustomNotificationProps } from '@proton/app-context/notifications/interfaces';
import { ATTACHMENT_MAX_SIZE } from '@proton/mail-composer/constants';
import { DRIVE_APP_NAME } from '@proton/shared/lib/constants';
import { shortHumanSize } from '@proton/shared/lib/helpers/humanSize';

import { getShownFileName } from './saveToDriveFileName';

interface Props extends CustomNotificationProps {
    /** The Drive files that weren't attached. */
    fileNames: string[];
    /** Drive's own reason, shown only when one file wasn't attached. */
    driveMessage?: string;
    /** The one file wasn't attached because it's over the size limit, so trying again won't help. */
    tooBigToAttach?: boolean;
}

/** An element, not a string: the container renders string text as HTML, and Drive file names are user-chosen. */
const AttachFromDriveFailedNotification = ({ fileNames, driveMessage, tooBigToAttach }: Props) => {
    const shownFileNames = fileNames.map((fileName) => getShownFileName(fileName));

    if (shownFileNames.length === 1) {
        const [shownFileName] = shownFileNames;
        if (tooBigToAttach) {
            const readableAttachmentMaxSize = shortHumanSize(ATTACHMENT_MAX_SIZE);
            return (
                <span>
                    {
                        // translator: readableAttachmentMaxSize is the attachment size limit, for example "24 MB"
                        c('Error')
                            .t`Couldn't attach ${shownFileName} from ${DRIVE_APP_NAME}. Attachments are limited to ${readableAttachmentMaxSize}.`
                    }
                </span>
            );
        }
        return (
            <span>
                {c('Error').t`Couldn't attach ${shownFileName} from ${DRIVE_APP_NAME}. Try again.`}
                {driveMessage ? ` ${driveMessage}` : ''}
            </span>
        );
    }

    const fileCount = shownFileNames.length;
    const names = shownFileNames.join(', ');
    return (
        <span>
            {
                /*
                 * translator: fileCount is the number of files that weren't attached (2 or more), names is their names separated by commas
                 * Example: Couldn't attach 2 files from Proton Drive: invoice.pdf, photo.jpg
                 */
                c('Error').ngettext(
                    msgid`Couldn't attach ${fileCount} file from ${DRIVE_APP_NAME}: ${names}`,
                    `Couldn't attach ${fileCount} files from ${DRIVE_APP_NAME}: ${names}`,
                    fileCount
                )
            }
        </span>
    );
};

export default AttachFromDriveFailedNotification;
