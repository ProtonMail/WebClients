import { useEffect } from 'react';

import { selectUser } from '@proton/account/user';
import { useConfig } from '@proton/app-context/useConfig';
import { useDrive } from '@proton/drive/sdk';
import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectIsGuest } from '@proton/meet/store/slices/userSlice';
import { isPaid } from '@proton/shared/lib/user/helpers';

export const useInitDrive = () => {
    const { init, drive } = useDrive();
    const { APP_NAME, APP_VERSION } = useConfig();
    const isGuest = useMeetSelector(selectIsGuest);
    const user = useMeetSelector(selectUser)?.value;

    useEffect(() => {
        if (drive) {
            return;
        }

        if (isGuest) {
            init({ appName: APP_NAME, appVersion: APP_VERSION, userPlan: 'anonymous' });
            return;
        }

        if (user) {
            init({ appName: APP_NAME, appVersion: APP_VERSION, userPlan: isPaid(user) ? 'paid' : 'free' });
        }
    }, [drive, isGuest, user, init, APP_NAME, APP_VERSION]);
};
