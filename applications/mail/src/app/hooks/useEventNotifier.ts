import { useEffect, useState } from 'react';

import { useUser } from '@proton/account/user/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useConfig } from '@proton/app-context/useConfig';
import useEventManager from '@proton/components/hooks/useEventManager';
import { getSilentApi } from '@proton/shared/lib/api/helpers/customConfig';
import { parseTimeoutIntervals } from '@proton/shared/lib/eventManager/parseTimeoutIntervals';
import { EventNotifier } from '@proton/shared/lib/eventNotifier/EventNotifier';
import { getEventNotifierUrl } from '@proton/shared/lib/eventNotifier/getEventNotifierUrl';
import {
    type EventNotifierLoopType,
    EventNotifierTransport,
    MAX_EXTENDED_EVENT_LOOP_INTERVAL,
} from '@proton/shared/lib/eventNotifier/interface';
import { SentryCommonInitiatives, captureInitiativeMessage, getSentryError } from '@proton/shared/lib/helpers/sentry';
import { useFlag } from '@proton/unleash/useFlag';
import { useVariant } from '@proton/unleash/useVariant';
import noop from '@proton/utils/noop';

/**
 * "Ping-o-matic": keeps a connection open to the event notifier and calls the event loop as soon as
 * the server signals that new events are available, on top of its regular polling. The connection
 * is held over SSE, or over WebSocket behind `PingOMaticWebSocket`, on the dedicated event notifier
 * domain behind `PingOMaticDedicatedDomain`, see `getEventNotifierUrl`.
 *
 * While pings can be received, the event loop polls at the intervals of the
 * `PingOMaticEventLoopInterval` variant payload (`{ "foreground": ms, "background": ms }`) instead
 * of the regular ones, so the interval can be ramped up per cohort while watching for missed pings.
 * Polling goes back to the regular intervals as soon as the connection can't be established or drops.
 *
 * `types` must be referentially stable, a module level constant for example.
 */
export const useEventNotifier = ({
    types,
    debug,
}: {
    types: EventNotifierLoopType[];
    debug: (message: string, ...args: unknown[]) => void;
}) => {
    const api = useApi();
    const { API_URL } = useConfig();
    const eventManager = useEventManager();
    const { call } = eventManager;
    const isPingOMaticEnabled = useFlag('PingOMatic');
    const isDedicatedDomainEnabled = useFlag('PingOMaticDedicatedDomain');
    const transport = useFlag('PingOMaticWebSocket') ? EventNotifierTransport.WebSocket : EventNotifierTransport.Sse;
    const extendedIntervals = parseTimeoutIntervals(
        useVariant('PingOMaticEventLoopInterval').payload?.value,
        MAX_EXTENDED_EVENT_LOOP_INTERVAL
    );
    const extendedForeground = extendedIntervals?.foreground;
    const extendedBackground = extendedIntervals?.background;
    const [user] = useUser();
    const [isPingChannelActive, setIsPingChannelActive] = useState(false);

    useEffect(() => {
        if (!isPingOMaticEnabled) {
            return;
        }

        const eventNotifier = new EventNotifier({
            api: getSilentApi(api),
            url: getEventNotifierUrl({
                apiUrl: API_URL,
                origin: window.location.origin,
                useDedicatedDomain: isDedicatedDomainEnabled,
            }),
            transport,
            loops: types.map((Type) => ({ Type, Identifier: user.ID })),
            onPing: ({ type, connect }) => {
                debug(`Event notifier: ping received over ${transport} for the ${type} event loop`);
                // Pings received while a call is in flight, or waiting for pending actions, are coalesced by
                // the event manager.
                void call(connect ? 'Connect' : 'Ping').catch(noop);
            },
            onPingChannelChange: (active) => {
                debug(`Event notifier: ping channel ${active ? 'active' : 'inactive'} over ${transport}`);
                setIsPingChannelActive(active);
            },
            onError: (message, error) => {
                const sentryError = getSentryError(error);

                if (sentryError) {
                    captureInitiativeMessage(SentryCommonInitiatives.EVENT_NOTIFIER, `Event notifier: ${message}`, {
                        level: 'warning',
                        extra: { error: sentryError, transport },
                    });
                }
            },
        });

        eventNotifier.start();

        return () => {
            eventNotifier.stop();
        };
    }, [isPingOMaticEnabled, isDedicatedDomainEnabled, transport, api, API_URL, call, debug, types, user.ID]);

    useEffect(() => {
        if (!isPingChannelActive || extendedForeground === undefined || extendedBackground === undefined) {
            return;
        }

        eventManager.setIntervalsOverride?.({ foreground: extendedForeground, background: extendedBackground });

        return () => {
            eventManager.setIntervalsOverride?.(undefined);
        };
    }, [isPingChannelActive, extendedForeground, extendedBackground, eventManager]);

    return {
        isPingOMaticEnabled,
        /** Transport of the connection while pings can be received, undefined otherwise */
        activeTransport: isPingOMaticEnabled && isPingChannelActive ? transport : undefined,
    };
};
