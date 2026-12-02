import { addDays, startOfDay, subDays, subHours } from 'date-fns';

import { COUPON_CODES } from '@proton/payments/core/constants';
import type { MaybeFreeSubscription } from '@proton/payments/core/subscription/helpers';

import { HIDE_OFFER, OfferDuration, ReminderDates } from '../helpers/interface';
import {
    getSubscriptionAge,
    getWindowCoupon,
    getWindowEndDate,
    isInWindow,
    isLastDayOfWindow,
    roundToUpper,
    shouldOpenReminder,
} from './paidUserNudgeHelper';

const today = new Date();

const windowTests = [
    [{ day: 3, expected: false }],
    [{ day: 4, expected: true }],
    [{ day: 11, expected: true }],
    [{ day: 12, expected: false }],
    [{ day: 33, expected: false }],
    [{ day: 34, expected: true }],
    [{ day: 41, expected: true }],
    [{ day: 42, expected: false }],
    // No reminders after the second window
    [{ day: 80, expected: false }],
    [{ day: 600, expected: false }],
];

const lastWindowDayTests = [
    [{ day: 3, expected: false }],
    [{ day: ReminderDates.day4 + OfferDuration - 2, expected: false }],
    [{ day: ReminderDates.day4 + OfferDuration - 1, expected: true }],
    [{ day: ReminderDates.day34 + OfferDuration - 1, expected: true }],
    [{ day: 80 + OfferDuration - 1, expected: false }],
];

const roundingTest = [
    [{ value: 499, expected: 500 }],
    [{ value: 500, expected: 500 }],
    [{ value: 4899, expected: 4900 }],
    [{ value: 4888, expected: 4900 }],
    [{ value: 4323, expected: 4400 }],
    [{ value: 15588, expected: 15600 }],
    [{ value: 155890, expected: 155900 }],
];

const reminderShowData = [
    // Last day but hide offer
    [{ day: subDays(today, 10).getTime() / 1000, flag: HIDE_OFFER, expected: false }],
    [{ day: subDays(today, 10).getTime() / 1000, flag: 0, expected: true }],
    // Last day of offer so no reminder
    [{ day: subDays(today, 11).getTime() / 1000, flag: 0, expected: false }],
    [{ day: subDays(today, 10).getTime() / 1000, flag: subDays(today, 2).getTime() / 1000, expected: true }],
    [{ day: subDays(today, 10).getTime() / 1000, flag: subHours(today, 2).getTime() / 1000, expected: false }],
    // No reminders after the second window
    [{ day: subDays(today, 86).getTime() / 1000, flag: 0, expected: false }],
];

describe('Mail Paid user nudge', () => {
    describe('Offer window tests', () => {
        it.each(windowTests)('testing offer window for %s', (obj) => {
            expect(isInWindow(obj.day)).toBe(obj.expected);
        });
    });

    describe('Is last day of window', () => {
        it.each(lastWindowDayTests)('testing last offer day window for %s', (obj) => {
            expect(isLastDayOfWindow(obj.day)).toBe(obj.expected);
        });
    });

    describe('Should display reminder', () => {
        it.each(reminderShowData)('testing last offer day window for %s', (obj) => {
            expect(shouldOpenReminder(obj.day, obj.flag)).toBe(obj.expected);
        });
    });

    describe('Window coupon', () => {
        it.each([
            [3, null],
            [4, COUPON_CODES.ANNUALOFFER25],
            [11, COUPON_CODES.ANNUALOFFER25],
            [12, null],
            [33, null],
            [34, COUPON_CODES.ANNUALOFFER33],
            [41, COUPON_CODES.ANNUALOFFER33],
            [42, null],
            [600, null],
        ])('returns the coupon of the window for age %s', (age, expected) => {
            expect(getWindowCoupon(age)).toBe(expected);
        });
    });

    describe('Create time', () => {
        const mockDate = new Date('2027-01-20T12:00:00Z');

        beforeEach(() => {
            vi.spyOn(global.Date, 'now').mockImplementation(() => mockDate.getTime());
        });

        afterEach(() => {
            vi.restoreAllMocks();
        });

        const getSubscription = (createTime: number) =>
            ({
                CreateTime: createTime,
                PeriodStart: mockDate.getTime() / 1000,
                Plans: [],
            }) as unknown as MaybeFreeSubscription;

        it('computes the age from the create time and not from the period start', () => {
            const createTime = subDays(mockDate, 40).getTime() / 1000;
            expect(getSubscriptionAge(getSubscription(createTime))).toBe(40);
        });
    });

    describe('Number ceiling', () => {
        it.each(roundingTest)('testing last offer day window for %s', (obj) => {
            expect(roundToUpper(obj.value)).toBe(obj.expected);
        });
    });

    describe('Window end date', () => {
        const mockDate = new Date('2025-02-26T12:00:00Z');

        beforeEach(() => {
            jest.spyOn(global.Date, 'now').mockImplementation(() => mockDate.getTime());
        });

        afterEach(() => {
            jest.restoreAllMocks();
        });

        it('returns null when not in a window', () => {
            expect(getWindowEndDate(20)).toBeNull();
        });

        it('returns correct date for first day of window', () => {
            // ReminderDates.day4 (4) + OfferDuration (7) - 4 = 7 days remaining
            const expected = startOfDay(addDays(mockDate, 7));
            expect(getWindowEndDate(4)).toEqual(expected);
        });

        it('returns correct date for middle of window', () => {
            // ReminderDates.day4 (4) + OfferDuration (7) - 7 = 4 days remaining
            const expected = startOfDay(addDays(mockDate, 4));
            expect(getWindowEndDate(7)).toEqual(expected);
        });

        it('returns correct date for last day of window', () => {
            // ReminderDates.day4 (4) + OfferDuration (7) - 10 = 1 day remaining
            const expected = startOfDay(addDays(mockDate, 1));
            expect(getWindowEndDate(10)).toEqual(expected);
        });

        it('returns correct date in different window periods', () => {
            // Test window at day 34
            // ReminderDates.day34 (34) + OfferDuration (7) - 37 = 4 days remaining
            const expected = startOfDay(addDays(mockDate, 4));
            expect(getWindowEndDate(37)).toEqual(expected);
        });

        it('returns null after the last window', () => {
            expect(getWindowEndDate(83)).toBeNull();
        });
    });
});
