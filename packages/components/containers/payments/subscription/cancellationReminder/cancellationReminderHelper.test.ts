import { PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildEntitlementCatalog } from '@proton/payments/testing/buildEntitlementCatalog';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { prodCatalogGrantsForTesting } from '@proton/payments/testing/prodCatalogGrantsForTesting';
import { APPS, type APP_NAMES } from '@proton/shared/lib/constants';
import { Renew } from '@proton/shared/lib/payments/subscription/constants';

import {
    getSubscriptionToRemindAbout,
    markRemindersAsSeen,
    markSubscriptionRemindersAsSeen,
    markUserRemindersAsSeen,
    shouldDisplayReminder,
} from './cancellationReminderHelper';

describe('markRemindersAsSeen', () => {
    it('Should return undefined when no data passed', () => {
        const result = markRemindersAsSeen({});
        expect(result).toStrictEqual({});
    });

    // The default value of the flag is an empty array, we prevent calling the function in the code
    // but this tests makes sure that giving it an array won't break anything
    it('Should return empty object if an array is passed', () => {
        const result = markRemindersAsSeen([] as any);
        expect(result).toStrictEqual({});
    });

    it('Should return the same object if all values are at 2', () => {
        const toTest = { 'day-45': 2, 'day-30': 2 };
        const result = markRemindersAsSeen(toTest);
        expect(result).toStrictEqual(toTest);
    });

    it('Should change a single 1 to the value of 2', () => {
        const toTest = { 'day-45': 2, 'day-30': 1 };
        const result = markRemindersAsSeen(toTest);
        expect(result).toStrictEqual({ ...toTest, 'day-30': 2 });
    });

    it('Should change multiple 1 to the value of 2', () => {
        const toTest = { 'day-45': 2, 'day-30': 1, 'day-7': 1 };
        const result = markRemindersAsSeen(toTest);
        expect(result).toStrictEqual({ ...toTest, 'day-30': 2, 'day-7': 2 });
    });

    it('Should not change value if the number is unexpected', () => {
        const toTest = { 'day-45': 2, 'day-30': 0 };
        const result = markRemindersAsSeen(toTest);
        expect(result).toStrictEqual({ ...toTest });
    });

    it('Should not change value if the number is unexpected but change all 1 to 2', () => {
        const toTest = { 'day-45': 2, 'day-30': 0, 'day-7': 1 };
        const result = markRemindersAsSeen(toTest);
        expect(result).toStrictEqual({ ...toTest, 'day-7': 2 });
    });
});

describe('shouldDisplayReminder', () => {
    it('Should return false when no data passed', () => {
        const result = shouldDisplayReminder({});
        expect(result).toBe(false);
    });

    it('Should return false when all values are at 2', () => {
        const toTest = { 'day-45': 2, 'day-30': 2 };
        const result = shouldDisplayReminder(toTest);
        expect(result).toBe(false);
    });

    it('Should return true when a single value is at 1', () => {
        const toTest = { 'day-45': 2, 'day-30': 1 };
        const result = shouldDisplayReminder(toTest);
        expect(result).toBe(true);
    });

    it('Should return true when multiple values are at 1', () => {
        const toTest = { 'day-45': 2, 'day-30': 1, 'day-7': 1 };
        const result = shouldDisplayReminder(toTest);
        expect(result).toBe(true);
    });

    it('Should return false when all values are at 0', () => {
        const toTest = { 'day-45': 0, 'day-30': 0 };
        const result = shouldDisplayReminder(toTest);
        expect(result).toBe(false);
    });

    it('Should return true when a single value is at 1 and the rest at 0', () => {
        const toTest = { 'day-45': 0, 'day-30': 1 };
        const result = shouldDisplayReminder(toTest);
        expect(result).toBe(true);
    });
});

const inDays = (days: number) => Math.floor(Date.now() / 1000) + days * 24 * 60 * 60;

const cancelled = (plan: PLANS, ID: string, days: number, override: Partial<Subscription> = {}) =>
    buildSubscription(plan, { ID, Renew: Renew.Disabled, PeriodEnd: inDays(days), ...override });
const renewing = (plan: PLANS, ID: string) => buildSubscription(plan, { ID, PeriodEnd: inDays(10) });

const cancelledMailPlus = cancelled(PLANS.MAIL, 'mail-cancelled', 20);
const cancelledDrivePlus = cancelled(PLANS.DRIVE, 'drive-cancelled', 10);
const cancelledUnlimited = cancelled(PLANS.BUNDLE, 'unlimited-cancelled', 30);
const cancelledLumo = cancelled(PLANS.LUMO, 'lumo-cancelled', 3);
const cancelledMailPlusTrial = cancelled(PLANS.MAIL, 'mail-trial-cancelled', 10, { IsTrial: true });
const renewingMailPlus = renewing(PLANS.MAIL, 'mail-renewing');
const renewingLumo = renewing(PLANS.LUMO, 'lumo-renewing');

const entitlementCatalog = buildEntitlementCatalog(prodCatalogGrantsForTesting);
const due = { 'day-30': 1 };
const seen = { 'day-30': 2 };

const reminderSubscriptionId = (
    subscriptions: Subscription[],
    appName: APP_NAMES,
    { userReminders, subscriptionReminders }: { userReminders?: unknown; subscriptionReminders?: unknown }
) =>
    getSubscriptionToRemindAbout({
        subscriptions,
        entitlementCatalog,
        appName,
        userReminders,
        subscriptionReminders,
    })?.ID;

describe('getSubscriptionToRemindAbout with the per-subscription flag', () => {
    it('returns the subscription the due reminder names, in every app it covers', () => {
        const subscriptionReminders = { 'unlimited-cancelled': due };

        expect(reminderSubscriptionId([cancelledUnlimited], APPS.PROTONMAIL, { subscriptionReminders })).toBe(
            'unlimited-cancelled'
        );
        expect(reminderSubscriptionId([cancelledUnlimited], APPS.PROTONCALENDAR, { subscriptionReminders })).toBe(
            'unlimited-cancelled'
        );
        expect(reminderSubscriptionId([cancelledUnlimited], APPS.PROTONDRIVE, { subscriptionReminders })).toBe(
            'unlimited-cancelled'
        );
    });

    it('returns the reminded subscription of the app next to other subscriptions', () => {
        const subscriptions = [cancelledMailPlus, cancelledDrivePlus, cancelledLumo];
        const subscriptionReminders = { 'mail-cancelled': due, 'drive-cancelled': due, 'lumo-cancelled': due };

        expect(reminderSubscriptionId(subscriptions, APPS.PROTONMAIL, { subscriptionReminders })).toBe(
            'mail-cancelled'
        );
        expect(reminderSubscriptionId(subscriptions, APPS.PROTONDRIVE, { subscriptionReminders })).toBe(
            'drive-cancelled'
        );
    });

    it('returns nothing in Mail when the due reminder is for another product', () => {
        const subscriptions = [cancelledMailPlus, cancelledLumo];
        const subscriptionReminders = { 'mail-cancelled': seen, 'lumo-cancelled': due };

        expect(reminderSubscriptionId(subscriptions, APPS.PROTONMAIL, { subscriptionReminders })).toBe(undefined);
    });

    it('returns nothing for a reminder of a subscription that renews again, is a trial or is gone', () => {
        expect(
            reminderSubscriptionId([renewingMailPlus], APPS.PROTONMAIL, {
                subscriptionReminders: { 'mail-renewing': due },
            })
        ).toBe(undefined);
        expect(
            reminderSubscriptionId([cancelledMailPlusTrial], APPS.PROTONMAIL, {
                subscriptionReminders: { 'mail-trial-cancelled': due },
            })
        ).toBe(undefined);
        expect(
            reminderSubscriptionId([cancelledMailPlus], APPS.PROTONMAIL, {
                subscriptionReminders: { 'ended-subscription': due },
            })
        ).toBe(undefined);
    });

    it('ignores values that are not the expected shape', () => {
        expect(reminderSubscriptionId([cancelledMailPlus], APPS.PROTONMAIL, { subscriptionReminders: [] })).toBe(
            undefined
        );
        expect(
            reminderSubscriptionId([cancelledMailPlus], APPS.PROTONMAIL, {
                subscriptionReminders: { 'mail-cancelled': 'day-30' },
            })
        ).toBe(undefined);
    });
});

describe('getSubscriptionToRemindAbout with the per-user flag', () => {
    it('returns the only subscription when it is cancelled, covers the app and a reminder is due', () => {
        expect(reminderSubscriptionId([cancelledMailPlus], APPS.PROTONMAIL, { userReminders: due })).toBe(
            'mail-cancelled'
        );
    });

    it('returns nothing when the user has several subscriptions', () => {
        expect(reminderSubscriptionId([cancelledMailPlus, renewingLumo], APPS.PROTONMAIL, { userReminders: due })).toBe(
            undefined
        );
    });

    it('returns nothing when the only subscription does not cover the app, renews or the reminder was seen', () => {
        expect(reminderSubscriptionId([cancelledLumo], APPS.PROTONMAIL, { userReminders: due })).toBe(undefined);
        expect(reminderSubscriptionId([renewingMailPlus], APPS.PROTONMAIL, { userReminders: due })).toBe(undefined);
        expect(reminderSubscriptionId([cancelledMailPlus], APPS.PROTONMAIL, { userReminders: seen })).toBe(undefined);
        expect(reminderSubscriptionId([cancelledMailPlus], APPS.PROTONMAIL, { userReminders: [] })).toBe(undefined);
    });
});

describe('markUserRemindersAsSeen', () => {
    it('marks every due reminder as seen', () => {
        expect(markUserRemindersAsSeen({ 'day-45': 2, 'day-30': 1 })).toEqual({ 'day-45': 2, 'day-30': 2 });
    });

    it('returns nothing to write when no reminder is due or the value is not the expected shape', () => {
        expect(markUserRemindersAsSeen(seen)).toBe(undefined);
        expect(markUserRemindersAsSeen([])).toBe(undefined);
        expect(markUserRemindersAsSeen(undefined)).toBe(undefined);
    });
});

describe('markSubscriptionRemindersAsSeen', () => {
    it("marks only the shown subscription's reminders as seen", () => {
        const subscriptionReminders = { 'mail-cancelled': { 'day-45': 2, 'day-30': 1 }, 'lumo-cancelled': due };

        expect(markSubscriptionRemindersAsSeen(subscriptionReminders, cancelledMailPlus)).toEqual({
            'mail-cancelled': { 'day-45': 2, 'day-30': 2 },
            'lumo-cancelled': { 'day-30': 1 },
        });
    });

    it('returns nothing to write when the shown subscription has no due reminder', () => {
        expect(markSubscriptionRemindersAsSeen({ 'mail-cancelled': seen }, cancelledMailPlus)).toBe(undefined);
        expect(markSubscriptionRemindersAsSeen({ 'lumo-cancelled': due }, cancelledMailPlus)).toBe(undefined);
        expect(markSubscriptionRemindersAsSeen([], cancelledMailPlus)).toBe(undefined);
    });
});
