import { useCallback } from 'react';

import type { ComposerMessageHost } from '@proton/mail-composer/host/composerMessageHost';

import { useShowDriveFilePicker } from './MailDriveProvider';

export const useMailDriveFilePicker: ComposerMessageHost['useDriveFilePicker'] = () => {
    const showDriveFilePicker = useShowDriveFilePicker();

    const openDriveFilePicker = useCallback(() => {
        // Picked files aren't attached yet: Add just closes the picker.
        showDriveFilePicker?.({ mode: 'file', onPick: async () => {} });
    }, [showDriveFilePicker]);

    return { openDriveFilePicker: showDriveFilePicker ? openDriveFilePicker : undefined };
};
