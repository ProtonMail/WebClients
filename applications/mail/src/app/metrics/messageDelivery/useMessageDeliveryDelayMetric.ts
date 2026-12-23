import { useEffect, useState } from 'react';

import { serverTime } from '@protontech/crypto';

import { useSubscribeEventManager } from '@proton/components/hooks/useHandler';
import metrics from '@proton/metrics/metricsInstance';
import type { EventLoopCallContext } from '@proton/shared/lib/eventManager/eventManager';
import type { EventNotifierTransport } from '@proton/shared/lib/eventNotifier/interface';
import { useFlag } from '@proton/unleash/useFlag';

import type { Event } from '../../models/event';
import {
    LivePullDetector,
    type MessageDeliveryDelayLabels,
    getDeliveryDelaySeconds,
    getNotifierLabel,
    getReceivedMessageTimes,
    getTriggerLabel,
    shouldSampleDeliveries,
} from './messageDeliveryDelay';

interface Props {
    isPingOMaticEnabled: boolean;
    /** Transport of the event notifier connection, undefined while no ping can be received */
    activeTransport: EventNotifierTransport | undefined;
}

/**
 * Measures how long new messages take to reach an open client: from their reception by the
 * backend to their discovery by the event loop, both on the server clock (`serverTime` corrects
 * the local clock with the `Date` header of the API responses).
 */
export const useMessageDeliveryDelayMetric = ({ isPingOMaticEnabled, activeTransport }: Props) => {
    const isMailMetricsEnabled = useFlag('MailMetrics');
    const [livePullDetector] = useState(() => {
        return new LivePullDetector();
    });

    useEffect(() => {
        const handleVisibilityChange = () => {
            if (document.visibilityState === 'hidden') {
                livePullDetector.onHidden();
            } else {
                livePullDetector.onVisible();
            }
        };
        const handleResumed = () => {
            livePullDetector.onResumed();
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        document.addEventListener('resume', handleResumed);
        window.addEventListener('online', handleResumed);

        return () => {
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            document.removeEventListener('resume', handleResumed);
            window.removeEventListener('online', handleResumed);
        };
    }, [livePullDetector]);

    useSubscribeEventManager(({ Messages, More }: Event, context?: EventLoopCallContext) => {
        const isLivePull = livePullDetector.isLivePull(More === 1);

        if (!isLivePull || !isMailMetricsEnabled || !context) {
            return;
        }

        const receivedTimes = getReceivedMessageTimes(Messages);

        if (!receivedTimes.length) {
            return;
        }

        if (!shouldSampleDeliveries()) {
            return;
        }

        const discoveredAt = +serverTime();
        const labels: Omit<MessageDeliveryDelayLabels, 'trigger'> = {
            notifier: getNotifierLabel(isPingOMaticEnabled, activeTransport),
            event_loop_type: 'legacy',
            visibility: document.visibilityState === 'visible' ? 'foreground' : 'background',
        };

        receivedTimes.forEach((receivedAt) => {
            const delaySeconds = getDeliveryDelaySeconds(receivedAt, discoveredAt);

            if (delaySeconds === undefined) {
                return;
            }

            metrics.mail_message_delivery_delay_histogram.observe({
                Value: delaySeconds,
                Labels: { ...labels, trigger: getTriggerLabel(context.trigger) },
            });
        });
    });
};
