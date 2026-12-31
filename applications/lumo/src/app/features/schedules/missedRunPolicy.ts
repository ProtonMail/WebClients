import type { MissedRunPolicy } from '@proton/lumo-api-client/core/desktop-schedules';

import type { ScheduleSpace } from '../../types';
import type { ScheduleDetails } from './types';

/** Encrypted definitions from earlier clients can still contain the retired 'catch_up' value. */
export function resolveMissedRunPolicy(value: unknown): MissedRunPolicy {
    return value === 'run_once' || value === 'catch_up' ? 'run_once' : 'skip';
}

/** Keep one persisted copy of the policy and include it when opening the editor. */
export function getScheduleDetails(space: ScheduleSpace): ScheduleDetails {
    return {
        ...space.schedule,
        missedRunPolicy: resolveMissedRunPolicy(space.scheduleDefinition?.missedRunPolicy),
    };
}
