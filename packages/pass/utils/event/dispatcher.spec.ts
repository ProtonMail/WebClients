import type { Mock } from 'vitest';

import identity from '@proton/utils/identity';

import { msToEpoch } from '../time/epoch';
import {
    type EventDispatcher,
    EventDispatchError,
    type EventDispatcherOptions,
    createEventDispatcher,
} from './dispatcher';

const nonEmptyBundle = JSON.stringify({ sendTime: msToEpoch(Date.now() + 60_000), events: ['evt_1'], retryCount: 0 });
const pastBundle = JSON.stringify({ sendTime: msToEpoch(Date.now() - 1_000), events: ['evt_1'], retryCount: 0 });

describe('EventDispatcher', () => {
    let dispatcher: EventDispatcher<string>;
    let storage: { setItem: Mock; getItem: Mock; removeItem: Mock };
    let options: EventDispatcherOptions<string, string>;
    let alarm: { set: Mock; reset: Mock; when: Mock };
    let getEnabled: Mock;
    let dispatch: Mock;
    let getSendTime: Mock;
    let prepare: Mock;
    const key = 'test-key';

    beforeEach(() => {
        localStorage.clear();

        const getItem = vi.fn((key: string) => localStorage.getItem(key));
        const setItem = vi.fn((key: string, value: string) => localStorage.setItem(key, value));
        const removeItem = vi.fn((key: string) => localStorage.removeItem(key));

        storage = { setItem, getItem, removeItem };
        alarm = { set: vi.fn(), reset: vi.fn(), when: vi.fn() };
        getEnabled = vi.fn().mockReturnValue(true);
        dispatch = vi.fn().mockImplementation(async () => {});
        getSendTime = vi.fn().mockReturnValue(Date.now() + 60000);
        prepare = vi.fn().mockImplementation(identity);

        options = {
            id: 'test',
            alarm,
            maxRetries: 3,
            storage: storage as any,
            dispatch,
            getEnabled,
            getSendTime,
            getStorageKey: () => key,
            prepare,
        };

        dispatcher = createEventDispatcher(options);
    });

    describe('push', () => {
        test('should add an event to the buffer when enabled', async () => {
            const result = await dispatcher.push('evt_1');

            expect(result).toBe(true);
            expect(storage.setItem).toHaveBeenCalledWith(key, expect.stringContaining('"events":["evt_1"]'));
        });

        test('should not add an event when disabled', async () => {
            getEnabled.mockReturnValue(false);
            const result = await dispatcher.push('evt_1');

            expect(result).toBe(false);
            expect(storage.setItem).not.toHaveBeenCalled();
        });

        test('should set an alarm if no alarm is currently set', async () => {
            storage.getItem.mockResolvedValue(nonEmptyBundle);
            alarm.when.mockResolvedValue(undefined);
            await dispatcher.push('evt_1');

            expect(alarm.set).toHaveBeenCalled();
        });

        test('should set an alarm if no alarm is currently set', async () => {
            storage.getItem.mockResolvedValue(nonEmptyBundle);
            alarm.when.mockResolvedValue(Date.now() + 30000);
            await dispatcher.push('evt_2');

            expect(alarm.set).not.toHaveBeenCalled();
        });

        test('should append to existing bundle if one exists', async () => {
            storage.getItem.mockResolvedValue(nonEmptyBundle);
            await dispatcher.push('evt_2');

            expect(storage.setItem).toHaveBeenCalledWith(key, expect.stringContaining('"events":["evt_1","evt_2"]'));
        });

        test('should use prepare function if provided', async () => {
            storage.getItem.mockResolvedValue(null);
            prepare.mockImplementation((event) => event.toUpperCase());
            await dispatcher.push('evt_1');

            expect(storage.setItem).toHaveBeenCalledWith(key, expect.stringContaining('"events":["EVT_1"]'));
        });

        test('should support concurrent push calls', async () => {
            await Promise.all([
                dispatcher.push('evt_1'),
                dispatcher.push('evt_2'),
                dispatcher.push('evt_3'),
                dispatcher.push('evt_4'),
            ]);

            const data = JSON.parse(storage.getItem(key));
            expect(storage.setItem).toHaveBeenCalledTimes(4);
            expect(data.events).toEqual(['evt_1', 'evt_2', 'evt_3', 'evt_4']);
        });
    });

    describe('start', () => {
        test('should set up an alarm if events are in the buffer', async () => {
            storage.getItem.mockResolvedValue(nonEmptyBundle);
            alarm.when.mockResolvedValue(undefined);
            await dispatcher.start();

            expect(alarm.set).toHaveBeenCalled();
        });

        test('should not set up an alarm if the buffer is empty', async () => {
            storage.getItem.mockResolvedValue(null);
            await dispatcher.start();

            expect(alarm.set).not.toHaveBeenCalled();
        });

        test('should not set up an alarm if one is already set', async () => {
            storage.getItem.mockResolvedValue(nonEmptyBundle);
            alarm.when.mockResolvedValue(Date.now() + 30000);
            await dispatcher.start();

            expect(alarm.set).not.toHaveBeenCalled();
        });

        test('should stop the dispatcher if not enabled', async () => {
            getEnabled.mockReturnValue(false);
            alarm.when.mockResolvedValue(Date.now() + 30000);
            await dispatcher.start();

            expect(alarm.reset).toHaveBeenCalled();
            expect(storage.removeItem).toHaveBeenCalledWith(key);
        });
    });

    describe('stop', () => {
        test('should clear the alarm', () => {
            dispatcher.stop();
            expect(alarm.reset).toHaveBeenCalled();
        });

        test('should clear the buffer', () => {
            dispatcher.stop();
            expect(storage.removeItem).toHaveBeenCalledWith(key);
        });
    });

    describe('send', () => {
        test('should dispatch events when the send time has passed', async () => {
            storage.getItem.mockResolvedValue(pastBundle);
            dispatch.mockResolvedValue(undefined);
            await dispatcher.send();

            expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ events: ['evt_1'] }));
            expect(storage.removeItem).toHaveBeenCalledWith(key);
        });

        test('should not dispatch events when the send time has not passed', async () => {
            storage.getItem.mockResolvedValue(nonEmptyBundle);
            await dispatcher.send();

            expect(dispatch).not.toHaveBeenCalled();
            expect(storage.removeItem).not.toHaveBeenCalled();
        });

        test('should increase retry count on failed dispatch', async () => {
            storage.getItem.mockResolvedValue(pastBundle);
            dispatch.mockRejectedValue(new Error('Dispatch failed'));
            await dispatcher.send();

            expect(storage.setItem).toHaveBeenCalledWith(key, expect.stringContaining('"retryCount":1'));
        });

        test('should drop the bundle when the last retry fails', async () => {
            const lastRetryBundle = JSON.stringify({
                sendTime: msToEpoch(Date.now() - 1000),
                events: ['evt_1'],
                retryCount: 2,
            });

            storage.getItem.mockResolvedValue(lastRetryBundle);
            dispatch.mockRejectedValue(new Error('Dispatch failed'));
            await dispatcher.send();

            expect(dispatch).toHaveBeenCalled();
            expect(storage.removeItem).toHaveBeenCalledWith(key);
        });

        test('should wait for the next push or start to retry when no retry delay is set', async () => {
            storage.getItem.mockResolvedValue(pastBundle);
            dispatch.mockRejectedValue(new Error('Dispatch failed'));
            await dispatcher.send();

            expect(alarm.set).not.toHaveBeenCalled();
            expect(storage.setItem).toHaveBeenCalledWith(
                key,
                expect.stringContaining(`"sendTime":${JSON.parse(pastBundle).sendTime}`)
            );
        });

        test('should retry once the retry delay has passed', async () => {
            dispatcher = createEventDispatcher({ ...options, getRetryDelay: () => 300 });
            localStorage.setItem(key, pastBundle);
            dispatch.mockRejectedValue(new Error('Dispatch failed'));
            await dispatcher.send();

            expect(alarm.set).toHaveBeenCalledWith(expect.closeTo(Date.now() + 300_000, -4));
        });

        test('should not force a send while a retry is pending', async () => {
            localStorage.setItem(
                key,
                JSON.stringify({
                    sendTime: msToEpoch(Date.now() + 60_000),
                    events: ['evt_1'],
                    retryCount: 1,
                })
            );
            await dispatcher.send({ force: true });

            expect(dispatch).not.toHaveBeenCalled();
        });

        test('should only keep the events that failed', async () => {
            localStorage.setItem(key, JSON.stringify({ sendTime: 0, events: ['evt_1', 'evt_2'], retryCount: 0 }));
            dispatch.mockRejectedValue(new EventDispatchError(['evt_2'], false));
            await dispatcher.send();

            expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ events: ['evt_2'], retryCount: 1 });
        });

        test('should not count an offline failure as a retry', async () => {
            localStorage.setItem(key, JSON.stringify({ sendTime: 0, events: ['evt_1'], retryCount: 2 }));
            dispatch.mockRejectedValue(new EventDispatchError(['evt_1'], true));
            await dispatcher.send();

            expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ events: ['evt_1'], retryCount: 2 });
        });

        test('should send before the send time when forced', async () => {
            storage.getItem.mockResolvedValue(nonEmptyBundle);
            await dispatcher.send({ force: true });

            expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ events: ['evt_1'] }));
        });

        test('should keep events pushed while a bundle is being sent', async () => {
            localStorage.setItem(key, JSON.stringify({ sendTime: 0, events: ['evt_1'], retryCount: 0 }));
            let resolveDispatch: () => void = () => {};
            dispatch.mockImplementation(() => new Promise<void>((resolve) => (resolveDispatch = resolve)));

            const sending = dispatcher.send();
            await vi.waitFor(() => expect(dispatch).toHaveBeenCalled());
            const pushing = dispatcher.push('evt_2');
            resolveDispatch();
            await Promise.all([sending, pushing]);

            expect(JSON.parse(localStorage.getItem(key)!).events).toEqual(['evt_2']);
        });

        test('should keep failed events under the key they were read from when the user changes during a send', async () => {
            let currentKey = 'user-a';
            localStorage.setItem('user-a', JSON.stringify({ sendTime: 0, events: ['evt_1'], retryCount: 0 }));
            dispatch.mockImplementation(async () => {
                currentKey = 'user-b';
                throw new Error('500');
            });

            dispatcher = createEventDispatcher({ ...options, getStorageKey: () => currentKey });
            await dispatcher.send();

            expect(JSON.parse(localStorage.getItem('user-a')!).events).toEqual(['evt_1']);
            expect(localStorage.getItem('user-b')).toBeNull();
        });

        test('should clear the sent events of the user they were read from when the user changes during a send', async () => {
            let currentKey = 'user-a';
            localStorage.setItem('user-a', JSON.stringify({ sendTime: 0, events: ['evt_1'], retryCount: 0 }));
            localStorage.setItem('user-b', JSON.stringify({ sendTime: 0, events: ['evt_2'], retryCount: 0 }));
            dispatch.mockImplementation(async () => {
                currentKey = 'user-b';
            });

            dispatcher = createEventDispatcher({ ...options, getStorageKey: () => currentKey });
            await dispatcher.send();

            expect(localStorage.getItem('user-a')).toBeNull();
            expect(JSON.parse(localStorage.getItem('user-b')!).events).toEqual(['evt_2']);
        });
    });
});
