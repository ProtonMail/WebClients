import { useEffect } from 'react';

import { useConfig } from '@proton/app-context/useConfig';
import useDrawer from '@proton/components/hooks/drawer/useDrawer';
import { postMessageFromIframe } from '@proton/shared/lib/drawer/helpers';
import type { DrawerApp } from '@proton/shared/lib/drawer/interfaces';
import { DRAWER_EVENTS } from '@proton/shared/lib/drawer/interfaces';

export const useObserveDrawerIframeAppLocation = () => {
    const { APP_NAME } = useConfig();
    const { parentApp } = useDrawer();

    useEffect(() => {
        if (parentApp) {
            postMessageFromIframe(
                {
                    type: DRAWER_EVENTS.CHILD_URL_UPDATE,
                    payload: {
                        url: window.location.href,
                        app: APP_NAME as DrawerApp,
                    },
                },
                parentApp
            );
        }
        // Only report URL changes observed during a render, not changes to drawer context.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [window.location.href]);
};
