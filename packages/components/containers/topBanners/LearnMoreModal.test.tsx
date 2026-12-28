import { fireEvent, screen, waitFor } from '@testing-library/react';
import { addDays, getUnixTime } from 'date-fns';
import type { Mock } from 'vitest';

import { useOrganization } from '@proton/account/organization/hooks';
import { useGetPaymentMethods } from '@proton/account/paymentMethods/hooks';
import { getModelState } from '@proton/account/testing/getModelState';
import { useCanUpdateBilling } from '@proton/account/userPermissions/hooks';
import { getReadableTime } from '@proton/atoms/Time/Time';
import { PLANS } from '@proton/payments/core/constants';
import type { SavedPaymentMethod } from '@proton/payments/core/interface';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { getSubscriptionState } from '@proton/payments/testing/redux-state';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { buildUser } from '@proton/shared/testing/buildUser';

import { renderWithProviders } from '../../testing/renderWithProviders';
import { useCancelSubscriptionFlow } from '../payments/subscription/cancelSubscription/useCancelSubscriptionFlow';
import LearnMoreModal from './LearnMoreModal';

vi.mock('@proton/account/userPermissions/hooks', () => ({ useCanUpdateBilling: vi.fn() }));

vi.mock('@proton/account/paymentMethods/hooks', async () => ({
    ...(await vi.importActual('@proton/account/paymentMethods/hooks')),
    useGetPaymentMethods: vi.fn(),
}));

vi.mock('@proton/account/organization/hooks', async () => ({
    ...(await vi.importActual('@proton/account/organization/hooks')),
    useOrganization: vi.fn(),
}));

vi.mock('../payments/subscription/cancelSubscription/useCancelSubscriptionFlow', () => ({
    useCancelSubscriptionFlow: vi.fn(),
}));

describe('LearnMoreModal', () => {
    const inDays = (days: number) => getUnixTime(addDays(new Date(), days));

    const mailPlusTrial = buildSubscription(PLANS.MAIL, { ID: 'mail-trial', IsTrial: true, PeriodEnd: inDays(10) });
    const passPlusTrial = buildSubscription(PLANS.PASS, { ID: 'pass-trial', IsTrial: true, PeriodEnd: inDays(20) });

    const withSecondary = (first: Subscription, ...secondary: Subscription[]): Subscription => ({
        ...first,
        SecondarySubscriptions: secondary,
    });

    const cancelSubscription = vi.fn();

    const renderModal = (subscription: Subscription, storedSubscription: Subscription = subscription) =>
        renderWithProviders(<LearnMoreModal open onClose={vi.fn()} onExit={vi.fn()} subscription={subscription} />, {
            preloadedState: {
                user: getModelState(buildUser() as UserModel),
                subscription: getSubscriptionState(storedSubscription),
            },
        });

    const getFullSubscriptionParagraph = (planTitle: string, periodEnd: number) => {
        const expected = `Your full ${planTitle} subscription starts on ${getReadableTime({ value: periodEnd })}.`;
        return screen.getByText((_, element) => element?.tagName === 'P' && element.textContent === expected);
    };

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(useCanUpdateBilling).mockReturnValue([true, false]);
        (useOrganization as Mock).mockReturnValue([{}, false]);
        (useGetPaymentMethods as Mock).mockReturnValue(() => Promise.resolve([{ ID: 'card' } as SavedPaymentMethod]));
        (useCancelSubscriptionFlow as Mock).mockReturnValue({ cancelSubscription, cancelSubscriptionModals: null });
    });

    it.each([true, false])(
        'keeps trial details read-only without billing access (payment method present: %s)',
        async (hasCard) => {
            vi.mocked(useCanUpdateBilling).mockReturnValue([false, false]);
            if (!hasCard) {
                vi.mocked(useGetPaymentMethods).mockReturnValue(async () => []);
            }
            renderModal(mailPlusTrial);

            expect(await screen.findByText('Your free trial ends in 10 days')).toBeInTheDocument();
            if (hasCard) {
                expect(getFullSubscriptionParagraph('Mail Plus', mailPlusTrial.PeriodEnd)).toBeInTheDocument();
            } else {
                const endDate = getReadableTime({ value: mailPlusTrial.PeriodEnd });
                expect(screen.getByText(/Your Mail Plus trial ends on/)).toHaveTextContent(
                    `Your Mail Plus trial ends on ${endDate}.`
                );
            }
            expect(screen.queryByText(/cancel|add a payment method/i)).not.toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Got it' })).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: /Cancel subscription|Cancel trial/ })).not.toBeInTheDocument();
            expect(screen.queryByText('Add payment method')).not.toBeInTheDocument();
        }
    );

    it('offers to add a payment method with billing access and no saved card', async () => {
        vi.mocked(useGetPaymentMethods).mockReturnValue(async () => []);
        renderModal(mailPlusTrial);

        expect(await screen.findByText('Add a payment method')).toBeInTheDocument();
        expect(screen.getByText('Add payment method')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel trial' })).toBeInTheDocument();
    });

    it('describes the trial it is given', async () => {
        renderModal(mailPlusTrial);

        expect(await screen.findByText('Your free trial ends in 10 days')).toBeInTheDocument();
        expect(getFullSubscriptionParagraph('Mail Plus', mailPlusTrial.PeriodEnd)).toBeInTheDocument();
        expect(screen.getByText('Cancel anytime before then.')).toBeInTheDocument();
    });

    it('describes the trial it is given, not the trial that ends first', async () => {
        renderModal(passPlusTrial, withSecondary(mailPlusTrial, passPlusTrial));

        expect(await screen.findByText('Your free trial ends in 20 days')).toBeInTheDocument();
        expect(getFullSubscriptionParagraph('Pass Plus', passPlusTrial.PeriodEnd)).toBeInTheDocument();
        expect(screen.queryByText(/Mail Plus/)).not.toBeInTheDocument();
    });

    it('cancels the trial it is given', async () => {
        renderModal(passPlusTrial, withSecondary(mailPlusTrial, passPlusTrial));

        fireEvent.click(await screen.findByRole('button', { name: 'Cancel subscription' }));

        await waitFor(() => expect(cancelSubscription).toHaveBeenCalledWith({ subscription: passPlusTrial }));
    });
});
