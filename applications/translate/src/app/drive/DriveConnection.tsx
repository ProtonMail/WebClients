import { useEffect, useRef } from 'react';

import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import type { CustomNotificationProps } from '@proton/app-context/notifications/interfaces';
import { useConfig } from '@proton/app-context/useConfig';
import { useNotifications } from '@proton/app-context/useNotifications';
import useAppLink from '@proton/components/components/link/useAppLink';
import NotificationButton from '@proton/components/containers/notifications/NotificationButton';
import { useDrivePickerModal } from '@proton/drive/public/drivePickerModal';
import { getDrive, useDrive } from '@proton/drive/sdk';
import { APPS, DRIVE_APP_NAME, DRIVE_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import { isPaid } from '@proton/shared/lib/user/helpers';

import { getSafeFileName } from '../lib/fileName';
import type { DriveFileRequest, TranslateDrive } from './TranslateDriveProvider';
import { DriveFileTooLargeError, DriveFileUnverifiedError, downloadDriveFile } from './downloadDriveFile';
import { getDriveFileType } from './fileType';
import { DriveFullError, saveToDrive } from './saveToDrive';

interface SavedNotificationProps extends CustomNotificationProps {
    onOpen: () => void;
}

const SavedNotification = ({ onOpen, onClose }: SavedNotificationProps) => (
    <>
        <span>{c('Success').t`Saved to ${DRIVE_APP_NAME}`}</span>
        <NotificationButton
            onClick={() => {
                onOpen();
                onClose?.();
            }}
        >{c('Action').t`Open in ${DRIVE_SHORT_APP_NAME}`}</NotificationButton>
    </>
);

interface Props {
    /** Told what can be done with Drive once its code has loaded, and that nothing can when this unmounts. */
    onReady: (drive: TranslateDrive | undefined) => void;
}

/** It imports Drive's code, so it is only ever loaded lazily (`TranslateDriveProvider`). */
const DriveConnection = ({ onReady }: Props) => {
    const { APP_NAME, APP_VERSION } = useConfig();
    const [user] = useUser();
    const { init } = useDrive();
    const { drivePickerModal, showDrivePickerModal } = useDrivePickerModal();
    const { createNotification } = useNotifications();
    const appLink = useAppLink();

    /**
     * The client, started on first use (the picker or saving), not when the page loads: starting it stores a browser
     * identifier (`proton-drive-client-uid`), which a visit that never uses Drive has no need of. It outlives this
     * component, and starting it a second time throws.
     */
    const getStartedDrive = () => {
        if (!getDrive()) {
            init({ appName: APP_NAME, appVersion: APP_VERSION, userPlan: isPaid(user) ? 'paid' : 'free' });
        }
        return getDrive();
    };

    const chooseFile = ({ accept, getMaxBytes, onFile, onTooLarge }: DriveFileRequest) => {
        const drive = getStartedDrive();
        showDrivePickerModal({
            drive,
            mode: 'file',
            title: c('Title').t`Choose a file from ${DRIVE_APP_NAME}`,
            multiple: false,
            accept,
            // The picker shows a loader until this settles, then closes. A rejection keeps it open with an error,
            // to choose again. `signal` aborts when the user closes it before.
            onPick: async ([picked], { signal }) => {
                if (!picked) {
                    return;
                }
                // Whoever shared the file chose its name: every name made from it later starts clean.
                const name = getSafeFileName(picked.name);
                const maxBytes = getMaxBytes(name);
                // The size is what the uploader claimed: it only saves downloading a file that says it is too
                // large. The bytes that arrive enforce the limit.
                if (picked.size !== undefined && picked.size > maxBytes) {
                    onTooLarge(maxBytes);
                    return;
                }
                try {
                    const parts = await downloadDriveFile(drive, picked.uid, { maxBytes, signal });
                    if (signal.aborted) {
                        return;
                    }
                    onFile(
                        new File(parts, name, {
                            type: getDriveFileType(name, picked.mediaType),
                            lastModified: picked.modificationTime.getTime(),
                        })
                    );
                } catch (error) {
                    if (signal.aborted) {
                        return;
                    }
                    if (error instanceof DriveFileTooLargeError) {
                        onTooLarge(maxBytes);
                        return;
                    }
                    if (error instanceof DriveFileUnverifiedError) {
                        // No way to go on: the content may not be what its author wrote.
                        createNotification({
                            type: 'error',
                            text: c('Error')
                                .t`This file's signature couldn't be verified, so it wasn't added. Choose another file.`,
                        });
                        return;
                    }
                    throw error;
                }
            },
        });
    };

    const saveFile = async (file: Blob, name: string) => {
        try {
            const { drivePath } = await saveToDrive(getStartedDrive(), file, name);
            createNotification({
                type: 'success',
                text: <SavedNotification onOpen={() => appLink(drivePath, APPS.PROTONDRIVE, true)} />,
            });
        } catch (error) {
            createNotification({
                type: 'error',
                text:
                    error instanceof DriveFullError
                        ? c('Error').t`Your ${DRIVE_APP_NAME} storage is full. Free up space and try again.`
                        : c('Error').t`The file couldn't be saved to ${DRIVE_APP_NAME}. Try again.`,
            });
        }
    };

    // What is handed out stays the same for the life of the client, and always runs the latest of the two.
    const actions = { chooseFile, saveFile };
    const actionsRef = useRef(actions);
    actionsRef.current = actions;

    // Offered as soon as Drive's code has loaded: the client itself starts when one of them is first used.
    useEffect(() => {
        onReady({
            chooseFile: (request) => actionsRef.current.chooseFile(request),
            saveFile: (file, name) => actionsRef.current.saveFile(file, name),
        });
        return () => onReady(undefined);
    }, [onReady]);

    return drivePickerModal;
};

export default DriveConnection;
