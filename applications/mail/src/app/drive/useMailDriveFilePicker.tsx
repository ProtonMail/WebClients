import { useCallback } from 'react';

import type { ComposerMessageHost } from '@proton/mail-composer/host/composerMessageHost';

import { useMailDrive, useShowDriveFilePicker } from './MailDriveProvider';

export const useMailDriveFilePicker: ComposerMessageHost['useDriveFilePicker'] = () => {
    const { drive } = useMailDrive();
    const showDriveFilePicker = useShowDriveFilePicker();

    const openDriveFilePicker = useCallback(() => {
        // Picked files aren't attached yet: Add just closes the picker.
        if (drive) {
            showDriveFilePicker?.({ drive, mode: 'file', onPick: async () => {} });
        }
    }, [drive, showDriveFilePicker]);

    return { openDriveFilePicker: showDriveFilePicker ? openDriveFilePicker : undefined };
};
