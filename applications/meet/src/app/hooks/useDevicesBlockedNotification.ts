import { useEffect } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { useMeetStore } from '@proton/meet/store/hooks';
import type { MeetState } from '@proton/meet/store/rootReducer';
import {
    selectCameraPermission,
    selectMicrophonePermission,
} from '@proton/meet/store/slices/deviceManagementSlice/selectors';

const getBlockedDevices = (state: MeetState) => ({
    camera: selectCameraPermission(state) === 'denied',
    microphone: selectMicrophonePermission(state) === 'denied',
});

const getBlockedDevicesText = ({ camera, microphone }: ReturnType<typeof getBlockedDevices>) => {
    if (camera && microphone) {
        return c('Info').t`Please enable access to your microphone and camera for the best experience.`;
    }

    if (camera) {
        return c('Info').t`Please enable access to your camera for the best experience.`;
    }

    return c('Info').t`Please enable access to your microphone for the best experience.`;
};

export const useDevicesBlockedNotification = () => {
    const store = useMeetStore();
    const { createNotification } = useNotifications();

    useEffect(() => {
        // A block already present when the meeting opens was shown by the prejoin's blocked modal.
        let previous = getBlockedDevices(store.getState());

        return store.subscribe(() => {
            const blocked = getBlockedDevices(store.getState());
            const isNewlyBlocked = (blocked.camera && !previous.camera) || (blocked.microphone && !previous.microphone);
            previous = blocked;

            if (isNewlyBlocked) {
                createNotification({
                    key: 'devices-blocked',
                    type: 'warning',
                    text: getBlockedDevicesText(blocked),
                    showCloseButton: false,
                });
            }
        });
    }, [store, createNotification]);
};
