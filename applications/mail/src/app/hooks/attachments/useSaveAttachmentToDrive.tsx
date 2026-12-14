import { useEffect, useRef } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import useAppLink from '@proton/components/components/link/useAppLink';
import { useModalTwo } from '@proton/components/components/modalTwo/useModalTwo';
import type { ProtonDriveClient } from '@proton/drive/sdk';
import useIsMounted from '@proton/hooks/useIsMounted';
import { IcLockCheckFilled } from '@proton/icons/icons/IcLockCheckFilled';
import type { MessageStateWithData } from '@proton/mail-message/store/messages/messagesTypes';
import { getApiError, getIsConnectionIssue } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { APPS, DRIVE_APP_NAME } from '@proton/shared/lib/constants';
import { SentryMailInitiatives, traceInitiativeError } from '@proton/shared/lib/helpers/sentry';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import ConfirmSaveToDrive from '../../components/message/extrasFooter/attachment/ConfirmSaveToDrive';
import SavedToDriveNotification from '../../components/notifications/SavedToDriveNotification';
import { useMailDrive } from '../../drive/MailDriveProvider';
import type { DriveFile } from '../../helpers/attachment/saveToDrive';
import { attachmentDriveSaveByID } from '../../store/attachmentDriveSaves/attachmentDriveSavesSelectors';
import { attachmentDriveSavesActions } from '../../store/attachmentDriveSaves/attachmentDriveSavesSlice';
import { useMailDispatch, useMailStore } from '../../store/hooks';
import { useDownload } from './useDownload';
import { useDriveRoomCheck } from './useDriveRoomCheck';

type FailureStage = 'save' | 'upload';

/**
 * Reports a failure to Sentry without any error message or cause, which can carry user data such as the
 * attachment's name: only the stage, the reason, the error's class name and a numeric code when there is one.
 */
const reportFailure = (stage: FailureStage, reason: string, cause: unknown) => {
    const errorName = cause instanceof Error ? cause.name : typeof cause;
    const code = (cause as { code?: unknown } | null | undefined)?.code;
    const errorCode = typeof code === 'number' ? code : undefined;

    traceInitiativeError(
        SentryMailInitiatives.SAVE_TO_DRIVE,
        new Error(`Save to Drive failed (${stage}: ${reason}, ${errorName})`),
        {
            tags: { stage, reason },
            extra: { errorName, ...(errorCode !== undefined && { errorCode }) },
        }
    );
};

/**
 * Saves a received attachment to the root of My files and tells the person how it went. The handler is undefined
 * while Drive isn't available, and it never rejects: every outcome ends in a notification, or none after Cancel.
 */
export const useSaveAttachmentToDrive = (message: MessageStateWithData) => {
    const { drive } = useMailDrive();
    const { checkDriveRoom, showDriveFullError } = useDriveRoomCheck();
    const { prepareForDrive } = useDownload();
    const { createNotification } = useNotifications();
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

    const showError = (driveMessage?: string) => {
        createNotification({
            text: driveMessage || c('Error').t`Couldn't save the attachment to ${DRIVE_APP_NAME}. Try again.`,
            type: 'error',
        });
    };

    const getConfirmation = async (attachmentID: string) => {
        // The email closed while the attachment was prepared, so its signature warning can't open
        if (!isMounted()) {
            return false;
        }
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
        const { saveToDrive, SaveToDriveError } = await import(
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

        try {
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
        } catch (error) {
            if (!(error instanceof SaveToDriveError)) {
                throw error;
            }
            if (error.reason === 'storageFull') {
                dispatch(attachmentDriveSavesActions.clear(attachmentID));
                showDriveFullError();
                return;
            }
            dispatch(attachmentDriveSavesActions.failed(attachmentID));
            reportFailure('upload', error.reason, error.cause);
            showError(error.driveMessage);
        }
    };

    const save = async (client: ProtonDriveClient, attachment: Attachment) => {
        const attachmentID = attachment.ID || '';
        // Read before anything is awaited: a running save carries on, and another click starts nothing
        if (attachmentDriveSaveByID(store.getState(), { ID: attachmentID })?.status === 'saving') {
            return;
        }
        dispatch(attachmentDriveSavesActions.start(attachmentID));
        const stop = () => dispatch(attachmentDriveSavesActions.clear(attachmentID));

        // Checked before fetching, so an attachment that won't fit is never downloaded or decrypted
        if (!checkDriveRoom(attachment.Size ?? 0)) {
            stop();
            return;
        }
        try {
            const prepared = await prepareForDrive(message, attachment);
            if (prepared.status === 'cannotSave') {
                stop();
                showError();
                return;
            }
            if (prepared.status === 'signatureInvalid' && !(await getConfirmation(attachmentID))) {
                stop();
                return;
            }
            await upload(client, prepared.file, attachmentID);
        } catch (error) {
            dispatch(attachmentDriveSavesActions.failed(attachmentID));
            // Mail's request for the attachment failed: Mail already shows its usual message for that
            if (getApiError(error).status || getIsConnectionIssue(error)) {
                return;
            }
            reportFailure('save', 'unexpected', error);
            showError();
        }
    };

    const onSaveToDrive = drive
        ? (attachment: Attachment) => {
              return save(drive, attachment);
          }
        : undefined;

    return { onSaveToDrive, confirmSaveModal };
};
