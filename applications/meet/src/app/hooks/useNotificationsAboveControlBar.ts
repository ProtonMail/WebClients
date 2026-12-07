import { useEffect } from 'react';

import { useNotifications } from '@proton/app-context/useNotifications';

export const useNotificationsAboveControlBar = () => {
    const { setOffset } = useNotifications();

    useEffect(() => {
        // Any non-zero offset only switches on `notifications-container--shifted`, whose distance app.scss sets in rem
        setOffset({ y: 1 });

        return () => setOffset(undefined);
    }, [setOffset]);
};
