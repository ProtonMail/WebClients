import { c } from 'ttag';

import type { ProtonDriveClient } from '@proton/drive/sdk';
import { getMessageHasData } from '@proton/mail-message/helpers/message/messages';
import { useGetMessage } from '@proton/mail-message/hooks/message/useGetMessage';
import type { MessageState } from '@proton/mail-message/store/messages/messagesTypes';
import { MAIL_APP_NAME } from '@proton/shared/lib/constants';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import { useMailDrive } from '../../drive/MailDriveProvider';
import type { DriveFile } from '../../helpers/attachment/saveToDrive';
import {
    SaveToDriveError,
    getSaveToDriveFailure,
    getSaveToDriveFailureCause,
    getShouldReportSaveToDriveFailure,
    reportSaveToDriveFailure,
} from '../../helpers/attachment/saveToDriveFailure';
import { getUploadPercentage } from '../../helpers/attachment/saveToDriveProgress';
import { attachmentDriveSaveByID } from '../../store/attachmentDriveSaves/attachmentDriveSavesSelectors';
import { attachmentDriveSavesActions } from '../../store/attachmentDriveSaves/attachmentDriveSavesSlice';
import { useMailDispatch, useMailStore } from '../../store/hooks';
import { useDownload } from './useDownload';
import { useDriveRoomCheck } from './useDriveRoomCheck';
import { useSaveToDriveConfirmation } from './useSaveToDriveConfirmation';
import type { SavedDriveFile } from './useSaveToDriveNotifications';
import { useSaveToDriveNotifications } from './useSaveToDriveNotifications';

const getMailRequestFailureSentence = () => {
    return c('Error').t`We couldn't get the attachment from ${MAIL_APP_NAME}.`;
};

/**
 * How one attachment's save asks the signature question and tells how it went: on its own, or as part of a Save all,
 * whose saves share one question, one Drive full message and one saved message.
 */
interface SaveOptions {
    isFromSaveAll: boolean;
    askToSaveDespiteSignature: () => Promise<boolean> | undefined;
    showDriveFull: () => void;
    onSaved: (savedFile: SavedDriveFile) => void;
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
    const { showSaved, showSavedFiles, showCannotBeSaved, showCouldntSave, hideCouldntSave } =
        useSaveToDriveNotifications();
    const { confirmSaveModal, askToSaveDespiteSignature } = useSaveToDriveConfirmation();
    const store = useMailStore();
    const dispatch = useMailDispatch();

    /** The one place that decides what the person sees, and what's reported, for each kind of failure. */
    const fail = (attachment: Attachment, error: unknown, retry: () => Promise<void>, showDriveFull: () => void) => {
        const attachmentID = attachment.ID || '';
        const failure = getSaveToDriveFailure(error);
        if (getShouldReportSaveToDriveFailure(failure)) {
            reportSaveToDriveFailure(failure.kind, getSaveToDriveFailureCause(error));
        }

        const failWithTryAgain = (explanation?: string) => {
            const notificationID = showCouldntSave(attachment.Name, retry, explanation);
            dispatch(attachmentDriveSavesActions.failed({ attachmentID, notificationID }));
        };

        switch (failure.kind) {
            case 'driveFull':
                dispatch(attachmentDriveSavesActions.clear(attachmentID));
                showDriveFull();
                return;
            case 'cannotDecrypt':
                dispatch(attachmentDriveSavesActions.clear(attachmentID));
                showCannotBeSaved(attachment.Name);
                return;
            case 'mailRequestFailed':
                failWithTryAgain(failure.serverMessage || getMailRequestFailureSentence());
                return;
            case 'driveFailed':
                failWithTryAgain(failure.driveMessage);
                return;
            case 'unexpected':
                failWithTryAgain();
                return;
            default: {
                const unhandled: never = failure;
                return unhandled;
            }
        }
    };

    const upload = async (client: ProtonDriveClient, file: DriveFile, attachmentID: string) => {
        // Drive's code stays out of Mail's main bundle until someone saves
        const { saveToDrive } = await import(
            /* webpackChunkName: "mail-save-to-drive" */ '../../helpers/attachment/saveToDrive'
        );

        let shownPercentage: number | undefined;
        const onProgress = (uploadedBytes: number) => {
            const percentage = getUploadPercentage(uploadedBytes, file.size);
            // Drive reports every upload event, so only a new whole percentage reaches the store
            if (percentage === undefined || percentage === shownPercentage) {
                return;
            }
            shownPercentage = percentage;
            dispatch(attachmentDriveSavesActions.progress({ attachmentID, percentage }));
        };

        const savedFile: SavedDriveFile = await saveToDrive(client, file, onProgress);
        dispatch(attachmentDriveSavesActions.saved({ attachmentID, drivePath: savedFile.drivePath }));
        return savedFile;
    };

    const ownSaveOptions: SaveOptions = {
        isFromSaveAll: false,
        askToSaveDespiteSignature: () => askToSaveDespiteSignature(),
        showDriveFull: () => showDriveFullError(),
        onSaved: showSaved,
    };

    /** Saves one attachment. Failures show their own message, apart from Drive full, which goes to `showDriveFull`. */
    const save = async (client: ProtonDriveClient, attachment: Attachment, options: SaveOptions): Promise<void> => {
        const attachmentID = attachment.ID || '';
        // Read before anything is awaited: a running save carries on, and another click starts nothing
        const previousSave = attachmentDriveSaveByID(store.getState(), { ID: attachmentID });
        if (previousSave?.status === 'saving') {
            return;
        }
        if (previousSave?.status === 'failed' && previousSave.notificationID !== undefined) {
            hideCouldntSave(previousSave.notificationID);
        }
        dispatch(attachmentDriveSavesActions.start({ attachmentID, isFromSaveAll: options.isFromSaveAll }));
        const stop = () => dispatch(attachmentDriveSavesActions.clear(attachmentID));
        // The error message's Try again, which can run after the email has closed, saves on its own, never in a batch
        const retry = () => save(client, attachment, ownSaveOptions);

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
                const confirmation = options.askToSaveDespiteSignature();
                // The email closed while the attachment was prepared, so its signature warning can't open
                if (!confirmation) {
                    // A retry stays failed, to be tried again from the email where the warning can open
                    if (previousSave?.status === 'failed') {
                        dispatch(attachmentDriveSavesActions.failed({ attachmentID }));
                    } else {
                        stop();
                    }
                    return;
                }
                if (!(await confirmation)) {
                    stop();
                    return;
                }
                // Unlike download, which asks every time, the answer is kept so a retry doesn't ask again
                dispatch(attachmentDriveSavesActions.signatureAccepted(attachmentID));
            }
            options.onSaved(await upload(client, prepared.file, attachmentID));
        } catch (error) {
            fail(attachment, error, retry, options.showDriveFull);
        }
    };

    /**
     * Starts every attachment not already saving or saved, and ends in one message for those it saved. Its shared
     * state lives here rather than in the store: the store can't tell its saves from an attachment's own button or
     * Try again running at the same time, which keep their own messages.
     */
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

        let signatureConfirmation: Promise<boolean> | undefined;
        let isDriveFullShown = false;
        const savedFiles: SavedDriveFile[] = [];
        const options: SaveOptions = {
            isFromSaveAll: true,
            // Asked once: the answer covers its later files, also once the email has closed
            askToSaveDespiteSignature: () => {
                if (!signatureConfirmation) {
                    signatureConfirmation = askToSaveDespiteSignature(hasMultipleAttachments);
                }
                return signatureConfirmation;
            },
            // It names no file, so it's shown once
            showDriveFull: () => {
                if (!isDriveFullShown) {
                    isDriveFullShown = true;
                    showDriveFullError({ hasMultipleAttachments });
                }
            },
            onSaved: (savedFile) => {
                savedFiles.push(savedFile);
            },
        };
        await Promise.allSettled(attachmentsToSave.map((attachment) => save(client, attachment, options)));
        showSavedFiles(savedFiles);
    };

    const onSaveToDrive = drive
        ? (attachment: Attachment) => {
              return save(drive, attachment, ownSaveOptions);
          }
        : undefined;

    const onSaveAllToDrive = drive
        ? (attachments: Attachment[]) => {
              return saveAll(drive, attachments);
          }
        : undefined;

    return { onSaveToDrive, onSaveAllToDrive, confirmSaveModal };
};
