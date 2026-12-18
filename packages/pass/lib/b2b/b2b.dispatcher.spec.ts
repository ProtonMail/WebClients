import type { Mock } from 'vitest';

import type { B2BEvent } from '../../types/data/b2b';
import { B2BEventName } from '../../types/data/b2b';
import type { Maybe } from '../../types/utils';
import { UNIX_HOUR, UNIX_MINUTE } from '../../utils/time/constants';
import { getEpoch } from '../../utils/time/epoch';
import * as apiModule from '../api/api';
import { type B2BEventDispatcher, createB2BEventDispatcher } from './b2b.dispatcher';
import { getB2BEventsStorageKey } from './b2b.utils';

vi.mock('../api/api', () => ({ api: vi.fn() }));

/** `api` is generic, so its typed mock rejects these untyped stubs */
const api = apiModule.api as unknown as Mock;

const STORAGE_KEY = getB2BEventsStorageKey('user-1');

const itemRead = (shareId: string, itemId: string): B2BEvent<B2BEventName.ItemRead> => ({
    name: B2BEventName.ItemRead,
    timestamp: 1_700_000_000,
    shareId,
    itemId,
});

const monitorReport: B2BEvent<B2BEventName.ReportMonitor> = {
    name: B2BEventName.ReportMonitor,
    timestamp: 1_700_000_000,
    ReusedPasswords: 1,
    Inactive2FA: 2,
    ExcludedItems: 3,
    WeakPasswords: 4,
    CompromisedPasswords: null,
};

const offlineError = Object.assign(new Error('offline'), { name: 'OfflineError' });

const getStoredEvents = (): B2BEvent[] => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{"events":[]}').events;
const getSentItemIDs = () =>
    api.mock.calls.flatMap(([{ data }]) => data.ItemTimes?.map(({ ItemID }: { ItemID: string }) => ItemID) ?? []);

describe('B2B event dispatcher', () => {
    const alarm = { set: vi.fn(), reset: vi.fn(), when: vi.fn() };

    const createDispatcher = () =>
        createB2BEventDispatcher({
            alarm,
            storage: localStorage,
            getEnabled: () => true,
            getUserID: () => 'user-1',
        });

    /** Lets the send started by `push` finish */
    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

    const getStoredBundle = () => JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    const getRetryDelay = () => getStoredBundle().sendTime - getEpoch();

    const sendAfterRetryDelay = async (dispatcher: B2BEventDispatcher) => {
        vi.setSystemTime(Date.now() + 2 * UNIX_HOUR * 1000);
        await dispatcher.send();
    };

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.resetAllMocks();
        localStorage.clear();
        api.mockResolvedValue({});
    });

    afterEach(() => vi.useRealTimers());

    test('sends an item read as soon as the item is viewed', async () => {
        const dispatcher = createDispatcher();
        await dispatcher.push(itemRead('share-1', 'item-1'));
        await flush();

        expect(api).toHaveBeenCalledWith({
            url: 'pass/v1/share/share-1/item/read',
            method: 'put',
            data: { ItemTimes: [{ ItemID: 'item-1', Timestamp: 1_700_000_000 }] },
        });
        expect(getStoredEvents()).toEqual([]);
    });

    test('waits for the send time before sending a monitor report alone', async () => {
        const dispatcher = createDispatcher();
        await dispatcher.push(monitorReport, { dedupeKey: 'name' });
        await flush();

        expect(api).not.toHaveBeenCalled();
        expect(getStoredEvents()).toEqual([monitorReport]);
    });

    test('only sends again the share that failed', async () => {
        const events = [itemRead('share-1', 'item-1'), itemRead('share-2', 'item-2')];
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ sendTime: 0, events, retryCount: 0 }));
        api.mockImplementation(({ url }: { url: string }) =>
            url.includes('share-2') ? Promise.reject(new Error('500')) : Promise.resolve({})
        );

        const dispatcher = createDispatcher();
        await dispatcher.send();

        expect(getSentItemIDs()).toEqual(['item-1', 'item-2']);
        expect(getStoredEvents()).toEqual([itemRead('share-2', 'item-2')]);

        api.mockClear();
        api.mockResolvedValue({});
        await sendAfterRetryDelay(dispatcher);

        expect(getSentItemIDs()).toEqual(['item-2']);
        expect(getStoredEvents()).toEqual([]);
    });

    test('waits for the retry delay after a server error, even when another item is viewed', async () => {
        api.mockRejectedValue(new Error('500'));

        const dispatcher = createDispatcher();
        await dispatcher.push(itemRead('share-1', 'item-1'));
        await flush();
        await dispatcher.push(itemRead('share-1', 'item-2'));
        await flush();

        expect(api).toHaveBeenCalledTimes(1);

        api.mockResolvedValue({});
        await sendAfterRetryDelay(dispatcher);

        expect(getSentItemIDs()).toEqual(['item-1', 'item-1', 'item-2']);
        expect(getStoredEvents()).toEqual([]);
    });

    test('doubles the retry delay after each server error', async () => {
        api.mockRejectedValue(new Error('500'));

        const dispatcher = createDispatcher();
        await dispatcher.push(itemRead('share-1', 'item-1'));
        await flush();
        const firstDelay = getRetryDelay();
        await sendAfterRetryDelay(dispatcher);
        const secondDelay = getRetryDelay();

        expect(firstDelay).toBeGreaterThanOrEqual(UNIX_MINUTE);
        expect(firstDelay).toBeLessThan(1.5 * UNIX_MINUTE);
        expect(secondDelay).toBeGreaterThanOrEqual(2 * UNIX_MINUTE);
        expect(secondDelay).toBeLessThan(3 * UNIX_MINUTE);
    });

    test('retries every minute while offline', async () => {
        api.mockRejectedValue(offlineError);

        const dispatcher = createDispatcher();
        await dispatcher.push(itemRead('share-1', 'item-1'));
        await flush();
        for (let attempt = 0; attempt < 5; attempt++) await sendAfterRetryDelay(dispatcher);

        expect(getRetryDelay()).toBeGreaterThanOrEqual(UNIX_MINUTE);
        expect(getRetryDelay()).toBeLessThan(1.5 * UNIX_MINUTE);
    });

    test('sends a viewed item right away once back online', async () => {
        api.mockRejectedValue(offlineError);

        const dispatcher = createDispatcher();
        await dispatcher.push(itemRead('share-1', 'item-1'));
        await flush();

        api.mockClear();
        api.mockResolvedValue({});
        await dispatcher.push(itemRead('share-1', 'item-2'));
        await flush();

        expect(getSentItemIDs()).toEqual(['item-1', 'item-2']);
        expect(getStoredEvents()).toEqual([]);
    });

    test('drops events after 3 server errors', async () => {
        api.mockRejectedValue(new Error('500'));

        const dispatcher = createDispatcher();
        await dispatcher.push(itemRead('share-1', 'item-1'));
        await flush();
        await sendAfterRetryDelay(dispatcher);
        expect(getStoredEvents()).toHaveLength(1);

        await sendAfterRetryDelay(dispatcher);
        expect(api).toHaveBeenCalledTimes(3);
        expect(getStoredEvents()).toEqual([]);
    });

    test('keeps events while offline and sends them once back online', async () => {
        api.mockRejectedValue(offlineError);

        const dispatcher = createDispatcher();
        await dispatcher.push(itemRead('share-1', 'item-1'));
        await flush();
        for (let attempt = 0; attempt < 5; attempt++) await sendAfterRetryDelay(dispatcher);

        expect(getStoredEvents()).toHaveLength(1);

        api.mockResolvedValue({});
        await sendAfterRetryDelay(dispatcher);

        expect(getStoredEvents()).toEqual([]);
    });

    test('schedules unsent events again on start, even when a past alarm is still reported', async () => {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({ sendTime: 0, events: [itemRead('share-1', 'item-1')], retryCount: 0 })
        );
        let scheduled: Maybe<number> = Date.now() - 60_000;
        alarm.when.mockImplementation(() => scheduled);
        alarm.reset.mockImplementation(() => (scheduled = undefined));

        await createDispatcher().start();

        expect(alarm.set).toHaveBeenCalled();
    });
});
