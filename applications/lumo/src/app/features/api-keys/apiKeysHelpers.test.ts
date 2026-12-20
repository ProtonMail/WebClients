import { formatTokenCount, shortDayLabel } from '@proton/lumo-usage/usageFormat';

import { formatDate, getBalanceEstimate, getExpiryLabel, getSpendingLimitSummary } from './apiKeysHelpers';

describe('getExpiryLabel', () => {
    const decemberAt = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime() / 1000;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 11, 8, 9));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('says today for a key expiring later today', () => {
        expect(getExpiryLabel(decemberAt(8, 21))).toBe('Expires today');
    });

    it('says tomorrow for any time on the next calendar day', () => {
        expect(getExpiryLabel(decemberAt(9, 8))).toBe('Expires tomorrow');
        expect(getExpiryLabel(decemberAt(9, 20))).toBe('Expires tomorrow');
    });

    it('shows the date from the day after tomorrow', () => {
        expect(getExpiryLabel(decemberAt(10, 8))).toBe(`Expires ${formatDate(decemberAt(10, 8))}`);
    });

    it('shows the date of an expired key', () => {
        expect(getExpiryLabel(decemberAt(8, 8))).toBe(`Expired ${formatDate(decemberAt(8, 8))}`);
    });
});

describe('getBalanceEstimate', () => {
    it('counts the whole days the balance lasts at the average daily spend', () => {
        expect(getBalanceEstimate(25, 5)).toBe('About 5 days left at current usage');
        expect(getBalanceEstimate(29, 5)).toBe('About 5 days left at current usage');
    });

    it('warns when less than a day is left', () => {
        expect(getBalanceEstimate(4, 5)).toBe('Less than one day left at current usage');
    });

    it('caps the estimate at a year', () => {
        expect(getBalanceEstimate(365, 1)).toBe('About 365 days left at current usage');
        expect(getBalanceEstimate(366, 1)).toBe('More than a year left at current usage');
        expect(getBalanceEstimate(5, 0.0000011)).toBe('More than a year left at current usage');
    });

    it('has no estimate without spend', () => {
        expect(getBalanceEstimate(25, 0)).toBe('Usage estimate unavailable');
    });

    it('uses the singular for one day', () => {
        expect(getBalanceEstimate(5, 5)).toBe('About 1 day left at current usage');
    });

    it('has no estimate without a positive balance', () => {
        expect(getBalanceEstimate(0, 5)).toBeUndefined();
        expect(getBalanceEstimate(-3, 5)).toBeUndefined();
        expect(getBalanceEstimate(0, 0)).toBeUndefined();
    });
});

describe('formatTokenCount', () => {
    it('switches to millions when thousands would round to 1000.0k', () => {
        expect(formatTokenCount(999_950)).toBe('1.0M');
        expect(formatTokenCount(999_949)).toBe('999.9k');
    });
});

describe('shortDayLabel', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('labels a UTC usage date with its own day west of UTC', () => {
        vi.stubEnv('TZ', 'America/New_York');
        expect(new Date('2026-12-03').getDate()).toBe(2);
        expect(shortDayLabel('2026-12-03')).toBe('Dec 3');
    });
});

describe('getSpendingLimitSummary', () => {
    const autoTopUp = { enabled: true, amount: 50 };

    it('has no summary while automatic top-up is off', () => {
        expect(
            getSpendingLimitSummary(0, { ...autoTopUp, enabled: false }, { enabled: true, limit: 250 })
        ).toBeUndefined();
    });

    it('says automatic top-ups have no limit when it is off', () => {
        expect(getSpendingLimitSummary(300, autoTopUp, { enabled: false, limit: 250 })).toEqual({
            isLimitReached: false,
            text: 'No monthly limit on automatic top-ups',
        });
    });

    it('shows the credits bought automatically against the limit', () => {
        expect(getSpendingLimitSummary(150, autoTopUp, { enabled: true, limit: 250 })).toEqual({
            isLimitReached: false,
            text: 'Monthly spending limit: 150 credits of 250 credits bought automatically (60%)',
        });
    });

    it('counts the limit as reached once the next top-up would exceed it', () => {
        expect(getSpendingLimitSummary(201, autoTopUp, { enabled: true, limit: 250 })).toEqual({
            isLimitReached: true,
            text: 'Monthly spending limit reached. Automatic top-ups are paused until next month.',
        });
    });

    it('allows a last top-up that lands exactly on the limit', () => {
        expect(getSpendingLimitSummary(200, autoTopUp, { enabled: true, limit: 250 })?.isLimitReached).toBe(false);
    });
});
