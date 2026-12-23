import { useCallback } from 'react';

import { useNotifications } from '@proton/app-context/useNotifications';
import type { PickedFile } from '@proton/drive/public/drivePickerModal';
import type { ProtonDriveClient } from '@proton/drive/sdk';
import useIsMounted from '@proton/hooks/useIsMounted';
import {
    notifyAttachmentCountExceeded,
    notifyAttachmentSizeExceeded,
} from '@proton/mail-composer/helpers/attachment/attachmentUploader';
import type { ComposerMessageHost } from '@proton/mail-composer/host/composerMessageHost';
import { ATTACHMENT_MAX_COUNT } from '@proton/shared/lib/mail/constants';

import { notifyNotAttachedFromDrive } from '../components/notifications/notifyNotAttachedFromDrive';
import { fetchPickedDriveFilesOnDemand } from '../helpers/attachment/fetchPickedDriveFilesOnDemand';
import { getFetchedFiles, getNotAttachedResults } from '../helpers/attachment/pickedDriveFileResults';
import { reportFailedDownloads } from '../helpers/attachment/sendFromDriveFailure';
import { useMailDrive, useShowDriveFilePicker } from './MailDriveProvider';

export const useMailDriveFilePicker: ComposerMessageHost['useDriveFilePicker'] = ({
    getAttachmentsUsage,
    addAttachments,
}) => {
    const { drive } = useMailDrive();
    const showDriveFilePicker = useShowDriveFilePicker();
    const { createNotification } = useNotifications();
    const isMounted = useIsMounted();

    /** Resolves for every expected outcome, so the picker closes; an unexpected error rejects, so the picker shows it. */
    const attachPickedFiles = useCallback(
        async (client: ProtonDriveClient, pickedFiles: PickedFile[], signal: AbortSignal) => {
            const result = await fetchPickedDriveFilesOnDemand(client, pickedFiles, {
                getUsedBytes: () => getAttachmentsUsage().bytes,
                signal,
            });

            switch (result.status) {
                case 'cancelled':
                    return;
                case 'tooBig':
                    if (isMounted()) {
                        notifyAttachmentSizeExceeded(createNotification);
                    }
                    return;
                case 'done': {
                    const notAttached = getNotAttachedResults(result.files);
                    reportFailedDownloads(notAttached);
                    // A composer closed during the fetch gets nothing attached, so no message about it either
                    if (!isMounted()) {
                        return;
                    }
                    notifyNotAttachedFromDrive(createNotification, notAttached);
                    const files = getFetchedFiles(result.files);
                    if (!files.length) {
                        return;
                    }
                    // The picker closes in a microtask after this resolves. Attach in a later task, so that the
                    // image question never opens while the picker is still open.
                    setTimeout(() => {
                        if (isMounted()) {
                            addAttachments(files);
                        }
                    }, 0);
                    return;
                }
                default: {
                    const unhandled: never = result;
                    return unhandled;
                }
            }
        },
        [getAttachmentsUsage, addAttachments, createNotification, isMounted]
    );

    const openDriveFilePicker = useCallback(() => {
        if (!drive) {
            return;
        }
        const slotsLeft = ATTACHMENT_MAX_COUNT - getAttachmentsUsage().count;
        if (slotsLeft <= 0) {
            notifyAttachmentCountExceeded(createNotification, ATTACHMENT_MAX_COUNT);
            return;
        }
        showDriveFilePicker?.({
            drive,
            mode: 'file',
            maxItems: slotsLeft,
            // The picker shows a loader on Add until this resolves, then closes. Closing it first aborts `signal`.
            onPick: (pickedFiles, { signal }) => {
                return attachPickedFiles(drive, pickedFiles, signal);
            },
        });
    }, [drive, showDriveFilePicker, getAttachmentsUsage, createNotification, attachPickedFiles]);

    return { openDriveFilePicker: showDriveFilePicker ? openDriveFilePicker : undefined };
};
