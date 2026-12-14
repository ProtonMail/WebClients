import { useEffect } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';

import { useLumoSelector } from '../redux/hooks';

/** Tells the user, once per session, that chats can no longer be saved on this device. */
export const useLocalSaveFailedNotification = () => {
    const { createNotification } = useNotifications();
    const localSaveFailed = useLumoSelector((state) => state.errors.localSaveFailed);

    useEffect(() => {
        if (!localSaveFailed) {
            return;
        }
        createNotification({
            type: 'warning',
            // translator: Warning toast shown when saving a chat to the browser's local storage failed, usually because the storage is full.
            text: c('collider_2025: Error')
                .t`Chats can't be saved on this device, possibly because its storage for this app is full. They are still synced to your account.`,
        });

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [localSaveFailed]);
};
