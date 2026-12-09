import { fireEvent, screen } from '@testing-library/react';
import type { Mock } from 'vitest';

import { getModelState } from '@proton/account/testing/getModelState';
import { FeatureCode } from '@proton/features/interface';
import useFeatures from '@proton/features/useFeatures';
import { PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildEntitlementCatalog } from '@proton/payments/testing/buildEntitlementCatalog';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { prodCatalogGrantsForTesting } from '@proton/payments/testing/prodCatalogGrantsForTesting';
import { getSubscriptionState } from '@proton/payments/testing/redux-state';
import { Renew } from '@proton/shared/lib/payments/subscription/constants';
import { buildUser } from '@proton/shared/testing/buildUser';

import { renderWithProviders } from '../../../../testing/renderWithProviders';
import CancellationReminderModal from './CancellationReminderModal';

vi.mock('@proton/atoms/Portal/Portal');
vi.mock('@proton/features/useFeatures');
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => false }));
vi.mock('@proton/app-context/useConfig', () => ({ useConfig: () => ({ APP_NAME: 'proton-mail' }) }));

const february25 = Date.UTC(2027, 1, 25, 12) / 1000;
const january15 = Date.UTC(2027, 0, 15, 12) / 1000;

const mailPlus = (override: Partial<Subscription>) => buildSubscription(PLANS.MAIL, { ID: 'sub-mail', ...override });
const lumoPlus = (override: Partial<Subscription>) => buildSubscription(PLANS.LUMO, { ID: 'sub-lumo', ...override });

const updateUserReminders = vi.fn();
const updateSubscriptionReminders = vi.fn();

const renderModal = (
    subscription: Subscription,
    { userReminders, subscriptionReminders }: { userReminders?: unknown; subscriptionReminders?: unknown }
) => {
    (useFeatures as Mock).mockReturnValue({
        featuresFlags: [
            {
                code: FeatureCode.AutoDowngradeReminder,
                feature: { Value: userReminders ?? [] },
                loading: false,
                update: updateUserReminders,
            },
            {
                code: FeatureCode.AutoDowngradeReminderPerSubscription,
                feature: { Value: subscriptionReminders ?? [] },
                loading: false,
                update: updateSubscriptionReminders,
            },
        ],
    });

    return renderWithProviders(<CancellationReminderModal open />, {
        preloadedState: {
            user: getModelState(buildUser()),
            subscription: getSubscriptionState(subscription),
            entitlementCatalog: getModelState(buildEntitlementCatalog(prodCatalogGrantsForTesting)),
        },
    });
};

const title = 'Your subscription is ending soon';
const mailPlusFeature = 'Folders, labels and filters';

describe('CancellationReminderModal in Mail', () => {
    beforeEach(() => {
        updateUserReminders.mockReset();
        updateSubscriptionReminders.mockReset();
    });

    it('shows the Mail Plus subscription the per-subscription reminder names, next to a cancelled Lumo one', () => {
        const lumo = lumoPlus({ Renew: Renew.Disabled, PeriodEnd: january15 });

        renderModal(
            { ...mailPlus({ Renew: Renew.Disabled, PeriodEnd: february25 }), SecondarySubscriptions: [lumo] },
            { userReminders: { 'day-3': 1 }, subscriptionReminders: { 'sub-mail': { 'day-45': 1 } } }
        );

        expect(screen.getByText(title)).toBeInTheDocument();
        expect(screen.getByText('Reactivate by February 25th, 2027 to keep these features:')).toBeInTheDocument();
        expect(screen.getByText(mailPlusFeature)).toBeInTheDocument();
    });

    it("marks only the shown subscription's reminders and the per-user flag as seen on reactivate", () => {
        const lumo = lumoPlus({ Renew: Renew.Disabled, PeriodEnd: january15 });

        renderModal(
            { ...mailPlus({ Renew: Renew.Disabled, PeriodEnd: february25 }), SecondarySubscriptions: [lumo] },
            {
                userReminders: { 'day-45': 1 },
                subscriptionReminders: { 'sub-mail': { 'day-45': 1 }, 'sub-lumo': { 'day-3': 1 } },
            }
        );
        fireEvent.click(screen.getByText('Reactivate subscription'));

        expect(updateSubscriptionReminders).toHaveBeenCalledWith({
            'sub-mail': { 'day-45': 2 },
            'sub-lumo': { 'day-3': 1 },
        });
        expect(updateUserReminders).toHaveBeenCalledWith({ 'day-45': 2 });
    });

    it('shows the only cancelled Mail Plus subscription from the per-user flag', () => {
        renderModal(mailPlus({ Renew: Renew.Disabled, PeriodEnd: february25 }), { userReminders: { 'day-45': 1 } });

        expect(screen.getByText('Reactivate by February 25th, 2027 to keep these features:')).toBeInTheDocument();
    });

    it('renders nothing from the per-user flag when the user has several subscriptions', () => {
        const lumo = lumoPlus({ PeriodEnd: january15 });

        renderModal(
            { ...mailPlus({ Renew: Renew.Disabled, PeriodEnd: february25 }), SecondarySubscriptions: [lumo] },
            { userReminders: { 'day-45': 1 } }
        );

        expect(screen.queryByText(title)).not.toBeInTheDocument();
    });

    it('renders nothing when the only due reminder is for Lumo', () => {
        const lumo = lumoPlus({ Renew: Renew.Disabled, PeriodEnd: january15 });

        renderModal(
            { ...mailPlus({ PeriodEnd: february25 }), SecondarySubscriptions: [lumo] },
            { userReminders: { 'day-3': 1 }, subscriptionReminders: { 'sub-lumo': { 'day-3': 1 } } }
        );

        expect(screen.queryByText(title)).not.toBeInTheDocument();
    });
});
