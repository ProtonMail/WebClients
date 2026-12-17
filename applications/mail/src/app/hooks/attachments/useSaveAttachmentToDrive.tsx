import { useEffect, useRef } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import useAppLink from '@proton/components/components/link/useAppLink';
import { useModalTwo } from '@proton/components/components/modalTwo/useModalTwo';
import type { ProtonDriveClient } from '@proton/drive/sdk';
import useIsMounted from '@proton/hooks/useIsMounted';
import { IcLockCheckFilled } from '@proton/icons/icons/IcLockCheckFilled';
import { useGetMessage } from '@proton/mail-message/hooks/message/useGetMessage';
import type { MessageStateWithData } from '@proton/mail-message/store/messages/messagesTypes';
import { APPS, DRIVE_APP_NAME, MAIL_APP_NAME } from '@proton/shared/lib/constants';
import { SentryMailInitiatives, traceInitiativeError } from '@proton/shared/lib/helpers/sentry';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import ConfirmSaveToDrive from '../../components/message/extrasFooter/attachment/ConfirmSaveToDrive';
import SaveToDriveFailedNotification from '../../components/notifications/SaveToDriveFailedNotification';
import SavedToDriveNotification from '../../components/notifications/SavedToDriveNotification';
import { getShownFileName } from '../../components/notifications/saveToDriveFileName';
import { useMailDrive } from '../../drive/MailDriveProvider';
import type { DriveFile } from '../../helpers/attachment/saveToDrive';
import type { SaveToDriveFailure } from '../../helpers/attachment/saveToDriveFailure';
import {
    SaveToDriveError,
    getSaveToDriveFailure,
    getSaveToDriveFailureCause,
    getShouldReportSaveToDriveFailure,
} from '../../helpers/attachment/saveToDriveFailure';
import { attachmentDriveSaveByID } from '../../store/attachmentDriveSaves/attachmentDriveSavesSelectors';
import { attachmentDriveSavesActions } from '../../store/attachmentDriveSaves/attachmentDriveSavesSlice';
import { useMailDispatch, useMailStore } from '../../store/hooks';
import { useDownload } from './useDownload';
import { useDriveRoomCheck } from './useDriveRoomCheck';

const getMailRequestFailureSentence = () => {
    return c('Error').t`We couldn't get the attachment from ${MAIL_APP_NAME}.`;
};

/**
 * Reports a failure to Sentry without any error message or cause, which can carry user data such as the
 * attachment's name: only the kind of failure, the error's class name and a numeric code when there is one.
 */
const reportFailure = (reason: SaveToDriveFailure['kind'], cause: unknown) => {
    const errorName = cause instanceof Error ? cause.name : typeof cause;
    const code = (cause as { code?: unknown } | null | undefined)?.code;
    const errorCode = typeof code === 'number' ? code : undefined;

    traceInitiativeError(
        SentryMailInitiatives.SAVE_TO_DRIVE,
        new Error(`Save to Drive failed (${reason}, ${errorName})`),
        {
            tags: { reason },
            extra: { errorName, ...(errorCode !== undefined && { errorCode }) },
        }
    );
};

/**
 * Saves a received attachment to the root of My files and tells the person how it went. The handler is undefined
 * while Drive isn't available, and it never rejects: every outcome ends in a notification, or none after Cancel or
 * when the signature warning can't open.
 */
export const useSaveAttachmentToDrive = (message: MessageStateWithData) => {
    const { drive } = useMailDrive();
    const { hasDriveRoom, showDriveFullError } = useDriveRoomCheck();
    const { prepareForDrive } = useDownload();
    const getMessage = useGetMessage();
    const { createNotification, hideNotification } = useNotifications();
    // Here rather than in the message: notifications render outside Mail's router, which useAppLink needs
    const appLink = useAppLink();
    const [confirmSaveModal, showConfirmSave] = useModalTwo(ConfirmSaveToDrive);
    const store = useMailStore();
    const dispatch = useMailDispatch();
    const isMounted = useIsMounted();
    const attachmentIDsAwaitingConfirmationRef = useRef(new Set<string>());

    useEffect(() => {
        const attachmentIDsAwaitingConfirmation = attachmentIDsAwaitingConfirmationRef.current;
        // The signature warning never answers once its email closes, so its save would stay busy
        return () => {
            attachmentIDsAwaitingConfirmation.forEach((attachmentID) =>
                dispatch(attachmentDriveSavesActions.clear(attachmentID))
            );
        };
    }, [dispatch]);

    /** Shows the attachment's error message, whose Try again runs `retry`, and keeps the attachment failed. */
    const showCouldntSave = (attachment: Attachment, retry: () => Promise<void>, explanation?: string) => {
        const attachmentID = attachment.ID || '';
        const notificationID = createNotification({
            text: (
                <SaveToDriveFailedNotification
                    fileName={attachment.Name}
                    sentence={explanation || c('Error').t`We hit a snag while encrypting your file.`}
                    onRetry={() => {
                        void retry();
                    }}
                />
            ),
            type: 'error',
        });
        dispatch(attachmentDriveSavesActions.failed({ attachmentID, notificationID }));
    };

    /** The one place that decides what the person sees, and what's reported, for each kind of failure. */
    const fail = (attachment: Attachment, error: unknown, retry: () => Promise<void>) => {
        const attachmentID = attachment.ID || '';
        const failure = getSaveToDriveFailure(error);
        if (getShouldReportSaveToDriveFailure(failure)) {
            reportFailure(failure.kind, getSaveToDriveFailureCause(error));
        }

        switch (failure.kind) {
            case 'driveFull':
                dispatch(attachmentDriveSavesActions.clear(attachmentID));
                showDriveFullError();
                return;
            case 'cannotDecrypt': {
                dispatch(attachmentDriveSavesActions.clear(attachmentID));
                const shownFileName = getShownFileName(attachment.Name);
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
                return;
            }
            case 'mailRequestFailed':
                showCouldntSave(attachment, retry, failure.serverMessage || getMailRequestFailureSentence());
                return;
            case 'driveFailed':
                showCouldntSave(attachment, retry, failure.driveMessage);
                return;
            case 'unexpected':
                showCouldntSave(attachment, retry);
                return;
            default: {
                const unhandled: never = failure;
                return unhandled;
            }
        }
    };

    const getConfirmation = async (attachmentID: string) => {
        attachmentIDsAwaitingConfirmationRef.current.add(attachmentID);
        try {
            await showConfirmSave({});
            return true;
        } catch {
            // Unlike download, Cancel isn't passed on: the attachment's button doesn't catch it
            return false;
        } finally {
            attachmentIDsAwaitingConfirmationRef.current.delete(attachmentID);
        }
    };

    const upload = async (client: ProtonDriveClient, file: DriveFile, attachmentID: string) => {
        // Drive's code stays out of Mail's main bundle until someone saves
        const { saveToDrive } = await import(
            /* webpackChunkName: "mail-save-to-drive" */ '../../helpers/attachment/saveToDrive'
        );

        let shownPercentage: number | undefined;
        const onProgress = (uploadedBytes: number) => {
            // An empty file has no percentage: it stays busy until Drive confirms
            if (file.size <= 0) {
                return;
            }
            // Held at 99 until Drive confirms: the bytes sent are encrypted, so they reach the size early
            const percentage = Math.min(99, Math.floor((uploadedBytes / file.size) * 100));
            // Drive reports every upload event, so only a new whole percentage reaches the store
            if (percentage === shownPercentage) {
                return;
            }
            shownPercentage = percentage;
            dispatch(attachmentDriveSavesActions.progress({ attachmentID, percentage }));
        };

        const { drivePath, name } = await saveToDrive(client, file, onProgress);
        dispatch(attachmentDriveSavesActions.saved({ attachmentID, drivePath }));
        createNotification({
            type: 'success',
            text: (
                <SavedToDriveNotification
                    fileName={name}
                    onOpenInDrive={() => appLink(drivePath, APPS.PROTONDRIVE, true)}
                />
            ),
            icon: IcLockCheckFilled,
        });
    };

    const save = async (client: ProtonDriveClient, attachment: Attachment): Promise<void> => {
        const attachmentID = attachment.ID || '';
        // Read before anything is awaited: a running save carries on, and another click starts nothing
        const previousSave = attachmentDriveSaveByID(store.getState(), { ID: attachmentID });
        if (previousSave?.status === 'saving') {
            return;
        }
        if (previousSave?.status === 'failed' && previousSave.notificationID !== undefined) {
            hideNotification(previousSave.notificationID);
        }
        dispatch(attachmentDriveSavesActions.start(attachmentID));
        const stop = () => dispatch(attachmentDriveSavesActions.clear(attachmentID));
        // The error message's Try again, which can run after the email has closed
        const retry = () => save(client, attachment);

        try {
            // Checked before fetching, so an attachment that won't fit is never downloaded or decrypted
            if (!hasDriveRoom(attachment.Size ?? 0)) {
                throw new SaveToDriveError({ kind: 'driveFull' });
            }
            // A permanently deleted email leaves Mail's store, so Mail's request for its attachment is never sent
            if (!getMessage(message.localID)) {
                throw new SaveToDriveError({ kind: 'mailRequestFailed' });
            }
            const prepared = await prepareForDrive(message, attachment);
            if (prepared.status === 'cannotSave') {
                throw new SaveToDriveError({ kind: 'cannotDecrypt' });
            }
            const isSignatureAccepted = previousSave?.status === 'failed' && !!previousSave.signatureAccepted;
            if (prepared.status === 'signatureInvalid' && !isSignatureAccepted) {
                // The email closed while the attachment was prepared, so its signature warning can't open
                if (!isMounted()) {
                    // A retry stays failed, to be tried again from the email where the warning can open
                    if (previousSave?.status === 'failed') {
                        dispatch(attachmentDriveSavesActions.failed({ attachmentID }));
                    } else {
                        stop();
                    }
                    return;
                }
                if (!(await getConfirmation(attachmentID))) {
                    stop();
                    return;
                }
                // Unlike download, which asks every time, the answer is kept so a retry doesn't ask again
                dispatch(attachmentDriveSavesActions.signatureAccepted(attachmentID));
            }
            await upload(client, prepared.file, attachmentID);
        } catch (error) {
            fail(attachment, error, retry);
        }
    };

    const onSaveToDrive = drive
        ? (attachment: Attachment) => {
              return save(drive, attachment);
          }
        : undefined;

    return { onSaveToDrive, confirmSaveModal };
};
