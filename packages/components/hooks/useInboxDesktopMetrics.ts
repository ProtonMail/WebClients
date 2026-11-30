import { useEffect } from 'react';

import {
    addIPCHostUpdateListener,
    canListenInboxDesktopHostMessages,
    hasInboxDesktopFeature,
    invokeInboxDesktopIPC,
} from '@proton/desktop/ipcHelpers';
import metrics from '@proton/metrics/metricsInstance';

export const useInboxDesktopMetrics = () => {
    useEffect(() => {
        if (!canListenInboxDesktopHostMessages || !hasInboxDesktopFeature('HeartbeatMetrics')) {
            return;
        }

        const metricsListener = addIPCHostUpdateListener('sentHeartbeatMetrics', (payload) => {
            metrics.desktop_inbox_heartbeat_total.increment(payload.Labels);
        });

        void invokeInboxDesktopIPC({ type: 'metricsListenerChanged', payload: 'ready' });

        return () => {
            void invokeInboxDesktopIPC({ type: 'metricsListenerChanged', payload: 'removed' });
            metricsListener.removeListener();
        };
    }, []);
};
