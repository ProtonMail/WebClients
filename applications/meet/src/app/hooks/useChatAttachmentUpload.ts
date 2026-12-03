import { useSyncExternalStore } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { useAnnounce } from '@proton/components/components/liveAnnouncer/useAnnounce';
import { ProtonDriveError, ValidationError } from '@proton/drive/sdk';
import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectUserId } from '@proton/meet/store/slices/userSlice';
import humanSize from '@proton/shared/lib/helpers/humanSize';

import { CHAT_ATTACHMENT_MAX_SIZE } from '../constants';
import { trashChatAttachment, uploadChatAttachment } from '../utils/chatAttachments/uploadChatAttachment';
import {
    getChatUploadState,
    removeChatUpload,
    setChatUploadState,
    subscribeChatUploads,
} from '../utils/chatAttachments/uploadStore';
import { reportUnexpectedDriveError } from '../utils/drive/driveErrors';
import { useStableCallback } from './useStableCallback';

const getUploadErrorMessage = (error: unknown) =>
    error instanceof ValidationError || error instanceof ProtonDriveError
        ? error.message
        : c('Error').t`Could not upload the file`;

/** The upload lives in a module-level store, so it survives the composer unmounting when the chat closes. */
export const useChatAttachmentUpload = (composerKey: string) => {
    const state = useSyncExternalStore(subscribeChatUploads, () => getChatUploadState(composerKey));
    const userId = useMeetSelector(selectUserId);
    const { createNotification } = useNotifications();
    const { reportMeetError } = useMeetErrorReporting();
    const announce = useAnnounce();

    const startUpload = async (file: File) => {
        const controller = new AbortController();
        setChatUploadState(composerKey, () => ({ status: 'uploading', file, progress: 0, controller }));

        try {
            const { attachment, nodeUid } = await uploadChatAttachment({
                file,
                userId,
                signal: controller.signal,
                report: reportMeetError,
                onProgress: (uploadedBytes) => {
                    if (controller.signal.aborted) {
                        return;
                    }

                    // The SDK counts encrypted bytes and thumbnails too, so it can pass the file size.
                    const progress = Math.min(100, Math.round((uploadedBytes / file.size) * 100));
                    setChatUploadState(composerKey, (latest) =>
                        latest.status === 'uploading' && latest.progress !== progress ? { ...latest, progress } : latest
                    );
                },
            });

            const discard = () => trashChatAttachment(nodeUid, reportMeetError);

            if (controller.signal.aborted) {
                void discard();
                return;
            }

            setChatUploadState(composerKey, () => ({ status: 'uploaded', file, attachment, discard }));
            announce(c('Accessibility announcement').t`${file.name} ready to send`);
        } catch (error) {
            if (!controller.signal.aborted) {
                reportUnexpectedDriveError(reportMeetError, 'Failed to upload a chat attachment', error);
                setChatUploadState(composerKey, () => ({
                    status: 'failed',
                    file,
                    error: getUploadErrorMessage(error),
                }));
            }
        }
    };

    const attach = useStableCallback((file: File): boolean => {
        const { status } = getChatUploadState(composerKey);

        if (status === 'uploading' || status === 'uploaded') {
            createNotification({ type: 'error', text: c('Error').t`Send or remove the attached file first` });
            return false;
        }

        if (status === 'sending') {
            createNotification({ type: 'error', text: c('Error').t`Wait for the attached file to be sent` });
            return false;
        }

        if (!file.size) {
            createNotification({ type: 'error', text: c('Error').t`The file is empty` });
            return false;
        }

        if (file.size > CHAT_ATTACHMENT_MAX_SIZE) {
            const maxSize = humanSize({ bytes: CHAT_ATTACHMENT_MAX_SIZE, fraction: 0 });
            createNotification({ type: 'error', text: c('Error').t`Files larger than ${maxSize} cannot be attached` });
            return false;
        }

        void startUpload(file);
        return true;
    });

    const retry = useStableCallback(() => {
        const current = getChatUploadState(composerKey);

        if (current.status === 'failed') {
            void startUpload(current.file);
        }
    });

    const remove = useStableCallback(() => removeChatUpload(composerKey));

    const startSending = useStableCallback(() => {
        const current = getChatUploadState(composerKey);

        if (current.status !== 'uploaded') {
            return undefined;
        }

        setChatUploadState(composerKey, () => ({ ...current, status: 'sending' }));
        return current.attachment;
    });

    /** A sent file is forgotten and stays in Drive for the receivers; an unsent one is ready to send again. */
    const finishSending = useStableCallback((isSent: boolean) => {
        setChatUploadState(composerKey, (current) => {
            if (current.status !== 'sending') {
                return current;
            }

            return isSent ? { status: 'idle' } : { ...current, status: 'uploaded' };
        });
    });

    return { state, attach, retry, remove, startSending, finishSending };
};
