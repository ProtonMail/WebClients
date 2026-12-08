import { useEffect } from 'react';

import { useConfig } from '@proton/app-context/useConfig';
import { useMeetStore } from '@proton/meet/store/hooks';
import { useFlag } from '@proton/unleash/useFlag';

import { reloadIfNewVersionAvailable } from '../../utils/reloadIfNewVersionAvailable';

export const useReloadIfNewVersionAvailableOnMount = () => {
    const config = useConfig();
    const store = useMeetStore();
    const isVersionCheckEnabled = useFlag('MeetVersionCheckBeforeJoin');

    useEffect(() => {
        if (isVersionCheckEnabled) {
            void reloadIfNewVersionAvailable({ config, getState: store.getState });
        }
    }, [config, store, isVersionCheckEnabled]);
};
