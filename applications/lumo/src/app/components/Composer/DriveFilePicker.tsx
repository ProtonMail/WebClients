import { forwardRef, useCallback, useImperativeHandle } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { type PickedFile, useDrivePickerModal } from '@proton/drive/public/drivePickerModal';
import { getDrive } from '@proton/drive/sdk';
import { DRIVE_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import humanSize from '@proton/shared/lib/helpers/humanSize';
import runInQueue from '@proton/shared/lib/helpers/runInQueue';
import { captureMessage } from '@proton/shared/lib/helpers/sentry';

import { MAX_ASSET_SIZE, MAX_PROVISIONAL_ATTACHMENTS } from '../../constants';
import { DriveFileTooLargeError, useDriveSDK } from '../../hooks/useDriveSDK';
import { useLumoFlags } from '../../hooks/useLumoFlags';
import { useIsGuest } from '../../providers/IsGuestProvider';
import { useLumoStore } from '../../redux/hooks';
import { selectProvisionalAttachments } from '../../redux/selectors';
import type { Message } from '../../types';
import { getAcceptAttributeString, getMimeTypeFromExtension, isDriveFileSupported } from '../../util/filetypes';
import { useExcelSheetSelection } from './ExcelSheetSelectionModal';
import { useFileHandling } from './hooks/useFileHandling';
import { useNativeComposerVisibilityApi } from './hooks/useNativeComposerVisibilityApi';

const DOWNLOAD_CONCURRENCY = 3;

export type DriveFilePickerHandle = {
    open: () => void;
};

type Props = {
    messageChain: Message[];
    spaceId?: string;
};

const SignedInDriveFilePicker = forwardRef<DriveFilePickerHandle, Props>(({ messageChain, spaceId }, ref) => {
    const { createNotification } = useNotifications();
    const { downloadFile } = useDriveSDK();
    const { drivePickerModal, showDrivePickerModal } = useDrivePickerModal();
    // The native shells draw their composer above the web view: hide it while the picker is on screen. The element is
    // null once the picker is closed and has left.
    useNativeComposerVisibilityApi({ hideComposer: drivePickerModal !== null });
    const { requestSheetSelection, modal: excelSheetSelectionModal } = useExcelSheetSelection();
    const store = useLumoStore();
    const { handleLocalFileProcessing } = useFileHandling({
        messageChain,
        spaceId,
        onSelectExcelSheets: requestSheetSelection,
    });

    const getRemainingSlots = useCallback(
        () => MAX_PROVISIONAL_ATTACHMENTS - selectProvisionalAttachments(store.getState()).length,
        [store]
    );

    const notifyLimitReached = useCallback(
        () =>
            createNotification({
                type: 'warning',
                text: c('collider_2025: Error')
                    .t`You can attach up to ${MAX_PROVISIONAL_ATTACHMENTS} files at a time. Remove some to add more.`,
            }),
        [createNotification]
    );

    /** Downloads a picked file, or tells the user why it can't be attached and returns nothing. */
    const download = useCallback(
        async (file: PickedFile, signal: AbortSignal): Promise<File | undefined> => {
            if (signal.aborted) {
                return;
            }
            // The picker already dims what Lumo can't read. This also catches what a type alone can't tell, like an
            // Illustrator file stored as a PDF.
            if (!isDriveFileSupported(file.name, file.mediaType)) {
                createNotification({
                    type: 'error',
                    text: c('collider_2025: Error').t`File "${file.name}" is not supported.`,
                });
                return;
            }

            const notifyTooLarge = () => {
                const maxSize = humanSize({ bytes: MAX_ASSET_SIZE, unit: 'MB', fraction: 0 });
                createNotification({
                    type: 'error',
                    text: c('collider_2025: Error')
                        .t`File "${file.name}" is too large. Maximum allowed size is ${maxSize}.`,
                });
            };

            // The size is what the uploader claimed: it only saves downloading a file that says it's too large.
            // `maxBytes` enforces the limit.
            if (file.size && file.size > MAX_ASSET_SIZE) {
                notifyTooLarge();
                return;
            }

            try {
                const data = await downloadFile(file.uid, undefined, { maxBytes: MAX_ASSET_SIZE, signal });
                return new File([data], file.name, {
                    type: file.mediaType || getMimeTypeFromExtension(file.name),
                    lastModified: file.modificationTime.getTime(),
                });
            } catch (error) {
                // The user closed the picker: nothing to tell or report.
                if (signal.aborted) {
                    return;
                }
                if (error instanceof DriveFileTooLargeError) {
                    notifyTooLarge();
                    return;
                }
                // Only the error's type: its message can hold the file name.
                captureMessage('Lumo: downloading a file picked in Drive failed', {
                    level: 'error',
                    extra: { errorName: error instanceof Error ? error.name : typeof error },
                });
                createNotification({
                    type: 'error',
                    text: c('collider_2025: Error').t`Failed to process ${DRIVE_SHORT_APP_NAME} file: ${file.name}`,
                });
            }
        },
        [createNotification, downloadFile]
    );

    /**
     * Processes the files one at a time, in the picked order: processing can ask which Excel sheets to use. Each file
     * is dropped from `files` once processed, so the bytes of the finished files can be freed while the rest go on.
     * The limit and its message are handled by `handleLocalFileProcessing`.
     */
    const attachInOrder = useCallback(
        async (files: (File | undefined)[]) => {
            for (let index = 0; index < files.length; index++) {
                const file = files[index];
                files[index] = undefined;
                if (file) {
                    await handleLocalFileProcessing(file);
                }
            }
            files.length = 0;
        },
        [handleLocalFileProcessing]
    );

    const open = useCallback(() => {
        // Read when called: the client is started by another instance of the Drive hook, so no render of this
        // component says when it is ready.
        const drive = getDrive();
        if (!drive) {
            createNotification({
                type: 'info',
                text: c('collider_2025: Info').t`${DRIVE_SHORT_APP_NAME} is still loading. Try again in a moment.`,
            });
            return;
        }
        const remainingSlots = getRemainingSlots();
        if (remainingSlots <= 0) {
            notifyLimitReached();
            return;
        }
        showDrivePickerModal({
            drive,
            mode: 'file',
            maxItems: remainingSlots,
            accept: getAcceptAttributeString().split(','),
            // The picker shows a loader on Add until the downloads end, then closes. It aborts `signal` if the user
            // closes it before.
            onPick: async (pickedFiles, { signal }) => {
                // Filled by the downloads and emptied one file at a time while attaching, so the finished files can be freed
                // before the last one is processed.
                const downloaded: (File | undefined)[] = [];
                await runInQueue(
                    pickedFiles.map((file, index) => async () => {
                        downloaded[index] = await download(file, signal);
                    }),
                    DOWNLOAD_CONCURRENCY
                );
                if (signal.aborted) {
                    return;
                }
                // The picker closes in a microtask after this resolves. Attach in a later task, so that the Excel sheet
                // dialog never opens while the picker is still open.
                setTimeout(() => attachInOrder(downloaded), 0);
            },
        });
    }, [attachInOrder, createNotification, download, getRemainingSlots, notifyLimitReached, showDrivePickerModal]);

    useImperativeHandle(ref, () => ({ open }), [open]);

    return (
        <>
            {drivePickerModal}
            {excelSheetSelectionModal}
        </>
    );
});
SignedInDriveFilePicker.displayName = 'SignedInDriveFilePicker';

/**
 * The shared Drive file picker (`@proton/drive/public/drivePickerModal`) behind the composer's "Add from Drive": picked
 * files are downloaded, then processed like local uploads. Open it with `ref.current.open()`.
 *
 * It renders only for signed-in users with the `DriveFilePicker` flag, as Drive isn't available to guests. Otherwise the
 * ref stays `null`: keep the previous "Add from Drive" for that case.
 */
export const DriveFilePicker = forwardRef<DriveFilePickerHandle, Props>((props, ref) => {
    const isGuest = useIsGuest();
    const { driveFilePicker } = useLumoFlags();
    return driveFilePicker && !isGuest ? <SignedInDriveFilePicker ref={ref} {...props} /> : null;
});
DriveFilePicker.displayName = 'DriveFilePicker';
