import { setMetricsEnabled } from '@proton/shared/lib/helpers/metrics';
import { initTracker, setTrackerInstance } from '@proton/telemetry-tracker/lib/tracker';
import { mockTracker } from '@proton/telemetry-tracker/testing';

import {
    trackAliasCreated,
    trackAliasSpotlightClicked,
    trackAliasSpotlightShown,
    trackCleanupClosed,
    trackCleanupShown,
    trackMailingListsSpotlightClicked,
    trackMailingListsSpotlightShown,
    trackSuccessShown,
} from './byoeInboxCleanupEvents';
import { mailContext } from './context';

/**
 * Pins the wire contract against `definitions/mail/byoe_inbox_cleanup.yaml` in the telemetry repo: the
 * strings here are the strings the aggregation reads.
 */
describe('byoeInboxCleanupEvents', () => {
    let tracked: ReturnType<typeof mockTracker>;

    const sentReports = () => {
        return tracked.reports.map(({ measurementGroup, event, dimensions, values, delay }) => {
            return { measurementGroup, event, dimensions, values, delay };
        });
    };

    const wireReport = (event: string, dimensions: Record<string, string>, values: Record<string, number> = {}) => {
        return { measurementGroup: 'mail.web.byoe_inbox_cleanup', event, dimensions, values, delay: true };
    };

    beforeEach(() => {
        tracked = mockTracker();
        mailContext.set({ plan: 'mail2022' });
    });

    afterEach(() => {
        tracked.restore();
        mailContext.reset();
    });

    it.each([
        { event: 'mailing_lists_spotlight_shown', track: trackMailingListsSpotlightShown },
        { event: 'mailing_lists_spotlight_clicked', track: trackMailingListsSpotlightClicked },
        { event: 'alias_spotlight_shown', track: trackAliasSpotlightShown },
        { event: 'alias_spotlight_clicked', track: trackAliasSpotlightClicked },
        { event: 'alias_created', track: trackAliasCreated },
    ])('sends $event with only the plan', ({ event, track }) => {
        track();

        expect(sentReports()).toEqual([wireReport(event, { plan: 'mail2022' })]);
    });

    it('sends cleanup_shown with the number of senders offered', () => {
        trackCleanupShown(7);

        expect(sentReports()).toEqual([wireReport('cleanup_shown', { plan: 'mail2022' }, { offered: 7 })]);
    });

    it('sends cleanup_closed with how it closed, what was ticked, archive as yes or no, and the totals', () => {
        trackCleanupClosed({
            how: 'skip',
            selection: 'some',
            archive: false,
            offered: 7,
            unsubscribed: 3,
        });

        expect(sentReports()).toEqual([
            wireReport(
                'cleanup_closed',
                { how: 'skip', selection: 'some', archive: 'no', plan: 'mail2022' },
                { offered: 7, unsubscribed: 3 }
            ),
        ]);
    });

    it('sends success_shown with the number of senders unsubscribed', () => {
        trackSuccessShown(5);

        expect(sentReports()).toEqual([wireReport('success_shown', { plan: 'mail2022' }, { unsubscribed: 5 })]);
    });
});

describe('byoeInboxCleanupEvents sending', () => {
    // The batch queue keeps the first flush callback for the whole file, so every case shares one api
    const api = vi.fn().mockResolvedValue({});

    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(Math, 'random').mockReturnValue(0);
        api.mockClear();
        initTracker({ api });
    });

    afterEach(() => {
        setMetricsEnabled(false);
        setTrackerInstance(undefined);
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    const waitPastDelayAndBatch = async () => {
        // Longest random delay (180 s) plus the batch flush interval (10 s)
        await vi.advanceTimersByTimeAsync(200 * 1000);
    };

    it('sends nothing when the person opted out of usage data', async () => {
        setMetricsEnabled(false);

        trackSuccessShown(3);
        await waitPastDelayAndBatch();

        expect(api).not.toHaveBeenCalled();
    });

    it('sends the report when usage data is on', async () => {
        setMetricsEnabled(true);

        trackSuccessShown(3);
        await waitPastDelayAndBatch();

        expect(api).toHaveBeenCalledTimes(1);
        expect(api.mock.calls[0][0]).toMatchObject({
            url: 'data/v1/stats/multiple',
            data: {
                EventInfo: [
                    {
                        MeasurementGroup: 'mail.web.byoe_inbox_cleanup',
                        Event: 'success_shown',
                        Values: { unsubscribed: 3 },
                    },
                ],
            },
        });
    });
});
