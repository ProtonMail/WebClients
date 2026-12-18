import { getIsOfflineError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import chunk from '@proton/utils/chunk';

import { MAX_MAX_BATCH_PER_REQUEST } from '../../constants';
import type { ItemMarkAsReadRequest } from '../../types/api/pass';
import { type B2BEvent, B2BEventName } from '../../types/data/b2b';
import type { MaybeNull } from '../../types/utils';
import { groupByKey } from '../../utils/array/group-by-key';
import type { EventBundle } from '../../utils/event/dispatcher';
import { EventDispatchError } from '../../utils/event/dispatcher';
import { truthy } from '../../utils/fp/predicates';
import { api } from '../api/api';
import { isB2BEvent } from './b2b.utils';

type B2BRequestFailure = { events: B2BEvent[]; error: unknown };

/** Resolves to the failure instead of rejecting so that one
 * failed request does not resend the events of the others */
const sendRequest = (events: B2BEvent[], request: Promise<unknown>): Promise<MaybeNull<B2BRequestFailure>> =>
    request.then(
        () => null,
        (error) => ({ events, error })
    );

const sendItemReadEvents = (events: B2BEvent<B2BEventName.ItemRead>[]) =>
    groupByKey(events, 'shareId')
        .flatMap((shareEvents) => chunk(shareEvents, MAX_MAX_BATCH_PER_REQUEST))
        .map((batch) => {
            const { shareId } = batch[0];

            const ItemTimes = batch.map<ItemMarkAsReadRequest>((event) => ({
                ItemID: event.itemId,
                Timestamp: event.timestamp,
            }));

            return sendRequest(
                batch,
                api({
                    url: `pass/v1/share/${shareId}/item/read`,
                    method: 'put',
                    data: { ItemTimes },
                })
            );
        });

const sendReportMonitor = (event: B2BEvent<B2BEventName.ReportMonitor>) =>
    sendRequest(
        [event],
        api({
            url: `pass/v1/organization/report/client_data`,
            method: 'POST',
            data: {
                ReusedPasswords: event.ReusedPasswords,
                Inactive2FA: event.Inactive2FA,
                ExcludedItems: event.ExcludedItems,
                WeakPasswords: event.WeakPasswords,
                ...(event.CompromisedPasswords !== null ? { CompromisedPasswords: event.CompromisedPasswords } : {}),
            },
        })
    );

export const sendB2BEventsBundle = async ({ events }: EventBundle<B2BEvent>): Promise<void> => {
    const latestMonitorReport = events
        .filter(isB2BEvent(B2BEventName.ReportMonitor))
        .reduce<MaybeNull<B2BEvent<B2BEventName.ReportMonitor>>>((acc, curr) => {
            return acc && acc.timestamp > curr.timestamp ? acc : curr;
        }, null);

    const results = await Promise.all([
        ...sendItemReadEvents(events.filter(isB2BEvent(B2BEventName.ItemRead))),
        ...(latestMonitorReport ? [sendReportMonitor(latestMonitorReport)] : []),
    ]);

    const failures = results.filter(truthy);

    if (failures.length > 0) {
        const failed = failures.flatMap(({ events }) => events);
        const offline = failures.some(({ error }) => getIsOfflineError(error));
        throw new EventDispatchError(failed, offline);
    }
};
