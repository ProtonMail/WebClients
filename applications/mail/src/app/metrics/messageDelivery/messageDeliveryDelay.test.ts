import type { MessageEvent } from '@proton/mail-message/models/event';
import { EVENT_ACTIONS } from '@proton/shared/lib/constants';
import { EventNotifierTransport } from '@proton/shared/lib/eventNotifier/interface';
import { MESSAGE_FLAGS } from '@proton/shared/lib/mail/constants';

import {
    LONG_HIDDEN_DURATION_MS,
    LivePullDetector,
    MAX_DELIVERY_DELAY_MS,
    getDeliveryDelaySeconds,
    getNotifierLabel,
    getReceivedMessageTimes,
    getTriggerLabel,
    shouldSampleDeliveries,
} from './messageDeliveryDelay';

const getMessageEvent = (Action: EVENT_ACTIONS, Flags: number, Time = 1000): MessageEvent => {
    return { ID: `${Action}-${Flags}-${Time}`, Action, Message: { Flags, Time } as MessageEvent['Message'] };
};

describe('messageDeliveryDelay', () => {
    describe('getReceivedMessageTimes', () => {
        it('should keep only the received messages the event created', () => {
            const events: MessageEvent[] = [
                getMessageEvent(EVENT_ACTIONS.CREATE, MESSAGE_FLAGS.FLAG_RECEIVED, 1000),
                getMessageEvent(EVENT_ACTIONS.UPDATE, MESSAGE_FLAGS.FLAG_RECEIVED, 2000),
                getMessageEvent(EVENT_ACTIONS.CREATE, MESSAGE_FLAGS.FLAG_SENT, 3000),
                getMessageEvent(EVENT_ACTIONS.CREATE, MESSAGE_FLAGS.FLAG_RECEIVED | MESSAGE_FLAGS.FLAG_IMPORTED, 4000),
                { ID: 'deleted', Action: EVENT_ACTIONS.DELETE },
                getMessageEvent(EVENT_ACTIONS.CREATE, MESSAGE_FLAGS.FLAG_RECEIVED | MESSAGE_FLAGS.FLAG_SENT, 5000),
            ];

            expect(getReceivedMessageTimes(events)).toEqual([1000 * 1000, 5000 * 1000]);
        });

        it('should handle events without messages', () => {
            expect(getReceivedMessageTimes(undefined)).toEqual([]);
        });
    });

    describe('getDeliveryDelaySeconds', () => {
        it('should return the delay in seconds', () => {
            expect(getDeliveryDelaySeconds(10_000, 13_500)).toBe(3.5);
        });

        it('should clamp a slightly negative delay to 0', () => {
            expect(getDeliveryDelaySeconds(10_000, 9_000)).toBe(0);
        });

        it('should ignore delays out of range', () => {
            expect(getDeliveryDelaySeconds(10_000, 5_000)).toBeUndefined();
            expect(getDeliveryDelaySeconds(0, MAX_DELIVERY_DELAY_MS + 1)).toBeUndefined();
        });
    });

    describe('getTriggerLabel', () => {
        it('should map the triggers to labels', () => {
            expect(getTriggerLabel('Connect')).toBe('connect');
            expect(getTriggerLabel('Ping')).toBe('ping');
            expect(getTriggerLabel('Timer')).toBe('timer');
            expect(getTriggerLabel('User')).toBe('user');
            expect(getTriggerLabel('Code')).toBe('code');
        });
    });

    it('should label the state of the event notifier', () => {
        expect(getNotifierLabel(false, undefined)).toBe('off');
        expect(getNotifierLabel(false, EventNotifierTransport.Sse)).toBe('off');
        expect(getNotifierLabel(true, undefined)).toBe('disconnected');
        expect(getNotifierLabel(true, EventNotifierTransport.Sse)).toBe('sse');
        expect(getNotifierLabel(true, EventNotifierTransport.WebSocket)).toBe('websocket');
    });

    it('should sample 10% of the batches', () => {
        expect(shouldSampleDeliveries(() => 0)).toBe(true);
        expect(shouldSampleDeliveries(() => 0.0999)).toBe(true);
        expect(shouldSampleDeliveries(() => 0.1)).toBe(false);
        expect(shouldSampleDeliveries(() => 0.99)).toBe(false);
    });

    describe('LivePullDetector', () => {
        it('should skip the initial pull and its following pages', () => {
            const detector = new LivePullDetector();

            expect(detector.isLivePull(true)).toBe(false);
            expect(detector.isLivePull(false)).toBe(false);
            expect(detector.isLivePull(false)).toBe(true);
        });

        it('should skip the pull after the tab was hidden for long', () => {
            let now = 0;
            const detector = new LivePullDetector(() => {
                return now;
            });
            detector.isLivePull(false);

            detector.onHidden();
            now += LONG_HIDDEN_DURATION_MS - 1;
            detector.onVisible();
            expect(detector.isLivePull(false)).toBe(true);

            detector.onHidden();
            now += LONG_HIDDEN_DURATION_MS;
            detector.onVisible();
            expect(detector.isLivePull(false)).toBe(false);
            expect(detector.isLivePull(false)).toBe(true);
        });

        it('should skip the pull after the network came back', () => {
            const detector = new LivePullDetector();
            detector.isLivePull(false);

            detector.onResumed();
            expect(detector.isLivePull(false)).toBe(false);
            expect(detector.isLivePull(false)).toBe(true);
        });
    });
});
