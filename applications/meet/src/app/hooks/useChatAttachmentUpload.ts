import { useRef, useSyncExternalStore } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { useAnnounce } from '@proton/components/components/liveAnnouncer/useAnnounce';
import { RateLimitedError, ValidationError } from '@proton/drive/sdk';
import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectUserId } from '@proton/meet/store/slices/userSlice';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import { getComposerAttachmentErrorText } from '../components/ChatMessage/ComposerAttachment';
import { CHAT_ATTACHMENT_MAX_SIZE } from '../constants';
import { prepareLocalAttachment } from '../utils/chatAttachments/attachmentStore';
import { trashChatAttachment, uploadChatAttachment } from '../utils/chatAttachments/uploadChatAttachment';
import type { ChatAttachmentUploadError } from '../utils/chatAttachments/uploadStore';
import {
    getChatUploadState,
    removeChatUpload,
    setChatUploadState,
    subscribeChatUploads,
} from '../utils/chatAttachments/uploadStore';
import { reportUnexpectedDriveError } from '../utils/drive/driveErrors';
import { useStableCallback } from './useStableCallback';

const getUploadFailure = (error: unknown): ChatAttachmentUploadError => {
    if (error instanceof RateLimitedError) {
        return 'rateLimited';
    }

    const isStorageFull =
        error instanceof ValidationError && error.code === API_CUSTOM_ERROR_CODES.INSUFFICIENT_STORAGE;

    return isStorageFull ? 'notEnoughStorage' : 'uploadFailed';
};

/** The upload lives in a module-level store, so it survives the composer unmounting when the chat closes. */
export const useChatAttachmentUpload = (composerKey: string) => {
    const state = useSyncExternalStore(subscribeChatUploads, () => getChatUploadState(composerKey));
    const userId = useMeetSelector(selectUserId);
    const { createNotification } = useNotifications();
    const { reportMeetError } = useMeetErrorReporting();
    const announce = useAnnounce();
    const errorAnnouncementCountRef = useRef(0);

    const announceError = (error: ChatAttachmentUploadError | 'tooBig') =>
        announce(getComposerAttachmentErrorText(error), {
            dedupeKey: `chat-attachment-error-${composerKey}-${++errorAnnouncementCountRef.current}`,
        });

    const startUpload = async (file: File) => {
        const controller = new AbortController();
        setChatUploadState(composerKey, () => ({ status: 'uploading', file, controller }));

        try {
            const { attachment, nodeUid, thumbnail } = await uploadChatAttachment({
                file,
                userId,
                signal: controller.signal,
                report: reportMeetError,
            });
            const showLocalCopy = await prepareLocalAttachment(attachment.url, file, thumbnail, reportMeetError);

            const discard = () => trashChatAttachment(nodeUid, reportMeetError);

            if (controller.signal.aborted) {
                void discard();
                return;
            }

            setChatUploadState(composerKey, () => ({ status: 'uploaded', file, attachment, discard, showLocalCopy }));
            announce(c('Accessibility announcement').t`${file.name} ready to send`);
        } catch (error) {
            if (!controller.signal.aborted) {
                reportUnexpectedDriveError(reportMeetError, 'Failed to upload a chat attachment', error);
                const failure = getUploadFailure(error);
                setChatUploadState(composerKey, () => ({ status: 'failed', file, error: failure }));
                announceError(failure);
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
            setChatUploadState(composerKey, () => ({ status: 'rejected' }));
            announceError('tooBig');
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

    const dismissTooBig = useStableCallback(() =>
        setChatUploadState(composerKey, (current) => (current.status === 'rejected' ? { status: 'idle' } : current))
    );

    const startSending = useStableCallback(() => {
        const current = getChatUploadState(composerKey);

        if (current.status !== 'uploaded') {
            return undefined;
        }

        setChatUploadState(composerKey, () => ({ ...current, status: 'sending' }));
        current.showLocalCopy();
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

    return { state, attach, retry, remove, dismissTooBig, startSending, finishSending };
};
