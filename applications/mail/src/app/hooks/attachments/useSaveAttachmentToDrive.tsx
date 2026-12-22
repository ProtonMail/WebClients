import { useEffect, useRef } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import useAppLink from '@proton/components/components/link/useAppLink';
import { useModalTwo } from '@proton/components/components/modalTwo/useModalTwo';
import type { ProtonDriveClient } from '@proton/drive/sdk';
import useIsMounted from '@proton/hooks/useIsMounted';
import { IcLockCheckFilled } from '@proton/icons/icons/IcLockCheckFilled';
import { getMessageHasData } from '@proton/mail-message/helpers/message/messages';
import { useGetMessage } from '@proton/mail-message/hooks/message/useGetMessage';
import type { MessageState } from '@proton/mail-message/store/messages/messagesTypes';
import { APPS, DRIVE_APP_NAME, MAIL_APP_NAME } from '@proton/shared/lib/constants';
import { SentryMailInitiatives, traceInitiativeError } from '@proton/shared/lib/helpers/sentry';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import ConfirmSaveToDrive from '../../components/message/extrasFooter/attachment/ConfirmSaveToDrive';
import SaveToDriveFailedNotification from '../../components/notifications/SaveToDriveFailedNotification';
import SavedFilesToDriveNotification from '../../components/notifications/SavedFilesToDriveNotification';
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

interface SavedDriveFile {
    name: string;
    drivePath: string;
}

/**
 * One Save all click. Only the saves it started share its end message, its Drive full message and its answer to the
 * signature warning. Kept here rather than in the store with the rest of the save state: the store can't tell these
 * saves from an attachment's own button or Try again running at the same time, which keep their own messages.
 */
interface SaveAllBatch {
    hasMultipleAttachments: boolean;
    savedFiles: SavedDriveFile[];
    isDriveFullShown: boolean;
    signatureConfirmation?: Promise<boolean>;
}

/**
 * Saves a received attachment, or with Save all each of a list's attachments, to the root of My files and tells the
 * person how it went. The handlers are undefined while Drive isn't available, and they never reject: every outcome
 * ends in a notification, or none after Cancel or when the signature warning can't open.
 */
export const useSaveAttachmentToDrive = (message: MessageState) => {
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
    const declinePendingConfirmationsRef = useRef(new Set<() => void>());

    useEffect(() => {
        const attachmentIDsAwaitingConfirmation = attachmentIDsAwaitingConfirmationRef.current;
        const declinePendingConfirmations = declinePendingConfirmationsRef.current;
        // The signature warning never answers once its email closes, so its save would stay busy
        return () => {
            attachmentIDsAwaitingConfirmation.forEach((attachmentID) =>
                dispatch(attachmentDriveSavesActions.clear(attachmentID))
            );
            // As Cancel, so a Save all waiting on the answer still ends
            declinePendingConfirmations.forEach((decline) => decline());
        };
    }, [dispatch]);

    const showSaved = ({ name, drivePath }: SavedDriveFile) => {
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
    const fail = (attachment: Attachment, error: unknown, retry: () => Promise<void>, batch?: SaveAllBatch) => {
        const attachmentID = attachment.ID || '';
        const failure = getSaveToDriveFailure(error);
        if (getShouldReportSaveToDriveFailure(failure)) {
            reportFailure(failure.kind, getSaveToDriveFailureCause(error));
        }

        switch (failure.kind) {
            case 'driveFull':
                dispatch(attachmentDriveSavesActions.clear(attachmentID));
                if (!batch) {
                    showDriveFullError();
                    return;
                }
                // It names no file, so a Save all shows it once
                if (!batch.isDriveFullShown) {
                    batch.isDriveFullShown = true;
                    showDriveFullError({ hasMultipleAttachments: batch.hasMultipleAttachments });
                }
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

    const getConfirmation = async (attachmentID: string, hasMultipleAttachments = false) => {
        attachmentIDsAwaitingConfirmationRef.current.add(attachmentID);
        let decline = () => {};
        const declined = new Promise<boolean>((resolve) => {
            decline = () => resolve(false);
        });
        declinePendingConfirmationsRef.current.add(decline);
        try {
            const confirmed = showConfirmSave({ hasMultipleAttachments }).then(() => true);
            return await Promise.race([confirmed, declined]);
        } catch {
            // Unlike download, Cancel isn't passed on: the attachment's button doesn't catch it
            return false;
        } finally {
            attachmentIDsAwaitingConfirmationRef.current.delete(attachmentID);
            declinePendingConfirmationsRef.current.delete(decline);
        }
    };

    const upload = async (client: ProtonDriveClient, file: DriveFile, attachmentID: string, batch?: SaveAllBatch) => {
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
        if (batch) {
            batch.savedFiles.push({ name, drivePath });
            return;
        }
        showSaved({ name, drivePath });
    };

    const save = async (client: ProtonDriveClient, attachment: Attachment, batch?: SaveAllBatch): Promise<void> => {
        const attachmentID = attachment.ID || '';
        // Read before anything is awaited: a running save carries on, and another click starts nothing
        const previousSave = attachmentDriveSaveByID(store.getState(), { ID: attachmentID });
        if (previousSave?.status === 'saving') {
            return;
        }
        if (previousSave?.status === 'failed' && previousSave.notificationID !== undefined) {
            hideNotification(previousSave.notificationID);
        }
        dispatch(attachmentDriveSavesActions.start({ attachmentID, isFromSaveAll: !!batch }));
        const stop = () => dispatch(attachmentDriveSavesActions.clear(attachmentID));
        // The error message's Try again, which can run after the email has closed, saves on its own, never in a batch
        const retry = () => save(client, attachment);

        try {
            // Checked before fetching, so an attachment that won't fit is never downloaded or decrypted
            if (!hasDriveRoom(attachment.Size ?? 0)) {
                throw new SaveToDriveError({ kind: 'driveFull' });
            }
            // Mail's request for the attachment needs the email: it's gone once permanently deleted, or not loaded yet
            if (!getMessage(message.localID) || !getMessageHasData(message)) {
                throw new SaveToDriveError({ kind: 'mailRequestFailed' });
            }
            const prepared = await prepareForDrive(message, attachment);
            if (prepared.status === 'cannotSave') {
                throw new SaveToDriveError({ kind: 'cannotDecrypt' });
            }
            const isSignatureAccepted = previousSave?.status === 'failed' && !!previousSave.signatureAccepted;
            if (prepared.status === 'signatureInvalid' && !isSignatureAccepted) {
                // A Save all asks once: its answer covers its later files, also once the email has closed
                let confirmation = batch?.signatureConfirmation;
                if (!confirmation) {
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
                    confirmation = getConfirmation(attachmentID, batch?.hasMultipleAttachments);
                    if (batch) {
                        batch.signatureConfirmation = confirmation;
                    }
                }
                if (!(await confirmation)) {
                    stop();
                    return;
                }
                // Unlike download, which asks every time, the answer is kept so a retry doesn't ask again
                dispatch(attachmentDriveSavesActions.signatureAccepted(attachmentID));
            }
            await upload(client, prepared.file, attachmentID, batch);
        } catch (error) {
            fail(attachment, error, retry, batch);
        }
    };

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

    /** Starts every attachment not already saving or saved, and ends in one message for those it saved. */
    const saveAll = async (client: ProtonDriveClient, attachments: Attachment[]) => {
        const state = store.getState();
        const attachmentsToSave = attachments.filter((attachment) => {
            const status = attachmentDriveSaveByID(state, { ID: attachment.ID || '' })?.status;
            return status !== 'saving' && status !== 'saved';
        });
        if (!attachmentsToSave.length) {
            return;
        }
        const hasMultipleAttachments = attachmentsToSave.length > 1;
        const totalSize = attachmentsToSave.reduce((total, attachment) => total + (attachment.Size ?? 0), 0);
        // Checked on the total before any starts, so a Save all that won't fit saves nothing
        if (!hasDriveRoom(totalSize)) {
            showDriveFullError({ hasMultipleAttachments });
            return;
        }
        const batch: SaveAllBatch = { hasMultipleAttachments, savedFiles: [], isDriveFullShown: false };
        await Promise.allSettled(attachmentsToSave.map((attachment) => save(client, attachment, batch)));
        showSavedFiles(batch.savedFiles);
    };

    const onSaveToDrive = drive
        ? (attachment: Attachment) => {
              return save(drive, attachment);
          }
        : undefined;

    const onSaveAllToDrive = drive
        ? (attachments: Attachment[]) => {
              return saveAll(drive, attachments);
          }
        : undefined;

    return { onSaveToDrive, onSaveAllToDrive, confirmSaveModal };
};
