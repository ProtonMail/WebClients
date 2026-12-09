import { useState } from 'react';

import { SECOND } from '@proton/shared/lib/constants';

import type { Gateway } from '../../../types/Gateway';
import type { GatewayTimelines } from '../timelines';
import { getLogicalServerPairs } from './getLogicalServerPairs';
import { mockGatewayTimelines } from './mockGatewayTimelines';
import { TIMELINE_RANGE_CONFIG } from './timelineRange';

const getEndOfCurrentLocalHour = () => {
    const end = new Date();
    end.setHours(end.getHours() + 1, 0, 0, 0);

    return end.getTime() / SECOND;
};

export type GatewayTimelinesState = { status: 'loading' } | { status: 'ready'; timelines: GatewayTimelines };

export const useGatewayTimelines = (gateway: Gateway) => {
    const [state, setState] = useState<GatewayTimelinesState>({
        status: 'loading',
    });

    const logicalServerPairs = getLogicalServerPairs(gateway);

    const load = () => {
        if (!logicalServerPairs.length) {
            return;
        }

        setState({ status: 'loading' });

        const End = getEndOfCurrentLocalHour();
        // TODO: when the real request replaces the mock, drop responses from superseded requests (e.g. a request
        // counter in a ref) so a slower, older response can't overwrite newer timelines after the servers change.
        // Ticket number VPNB2B-312
        void mockGatewayTimelines(
            logicalServerPairs.map(({ server }) => server.ID),
            { Start: End - TIMELINE_RANGE_CONFIG['30d'].seconds, End }
        ).then((timelines) => setState({ status: 'ready', timelines }));
    };

    return { state, load };
};
