import { getUnixTime } from 'date-fns';

import { CYCLE, PLANS } from '@proton/payments/core/constants';
import { buildLumoSubscription } from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';

import { hasSubscriptionStartedDaysAgo } from './hasSubscriptionStartedDaysAgo';

const now = new Date('2026-12-14T12:00:00Z');
const startedDaysAgo = (days: number) => getUnixTime(new Date(now.getTime() - days * 24 * 60 * 60 * 1000));

const mailPlus = (days: number) => buildSubscription(PLANS.MAIL, { ID: 'mail', PeriodStart: startedDaysAgo(days) });
const lumoPlus = (days: number) =>
    buildLumoSubscription(PLANS.LUMO, { ID: 'lumo', Cycle: CYCLE.MONTHLY, PeriodStart: startedDaysAgo(days) });

describe('hasSubscriptionStartedDaysAgo', () => {
    it('is true when the only subscription started 31 days ago', () => {
        expect(hasSubscriptionStartedDaysAgo([mailPlus(31)], 30, now)).toBe(true);
    });

    it('is false when the only subscription started 29 days ago', () => {
        expect(hasSubscriptionStartedDaysAgo([mailPlus(29)], 30, now)).toBe(false);
    });

    it('is false without subscriptions', () => {
        expect(hasSubscriptionStartedDaysAgo([], 30, now)).toBe(false);
    });

    it('is true when the second subscription started more than 30 days ago', () => {
        expect(hasSubscriptionStartedDaysAgo([lumoPlus(5), mailPlus(31)], 30, now)).toBe(true);
    });

    it('is false when every subscription started less than 30 days ago', () => {
        expect(hasSubscriptionStartedDaysAgo([lumoPlus(5), mailPlus(29)], 30, now)).toBe(false);
    });

    it('ignores a subscription without a period start', () => {
        expect(hasSubscriptionStartedDaysAgo([{ ...mailPlus(31), PeriodStart: 0 }], 30, now)).toBe(false);
    });
});
