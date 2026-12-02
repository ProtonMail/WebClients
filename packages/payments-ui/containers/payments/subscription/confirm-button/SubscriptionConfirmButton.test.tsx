import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { useApi } from '@proton/app-context/useApi';
import { usePaymentPollers } from '@proton/payments-hooks/ui/hooks/usePaymentPollers';
import { CYCLE, FREE_SUBSCRIPTION, PLANS } from '@proton/payments/core/constants';
import type { FreeSubscription } from '@proton/payments/core/interface';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { Renew } from '@proton/shared/lib/payments/subscription/constants';

import { type Props, SubscriptionConfirmButton } from './SubscriptionConfirmButton';

vi.mock('@proton/app-context/useApi');
vi.mock('@proton/payments-hooks/ui/hooks/usePaymentPollers');

vi.mock('./AddCreditCardButton', () => ({
    AddCreditCardButton: ({ onDone }: { onDone: () => void }) => (
        <button type="button" onClick={onDone}>
            Add credit card
        </button>
    ),
}));

vi.mock('./SubscriptionSubmitButton', () => ({
    SubscriptionSubmitButton: () => <button type="button">Submit</button>,
}));

const mockApi = vi.fn();
const mockPollRenewEnabled = vi.fn();
const mockCreateSubscriptionRenewEnabledPoller = vi.fn();

const renderButton = (subscription: Subscription | FreeSubscription, onDone = vi.fn()) => {
    const props = {
        subscription,
        paymentForbiddenReason: { forbidden: true, reason: 'already-subscribed' },
        hasPaymentMethod: false,
        onDone,
        withLoading: (run: () => Promise<void>) => run(),
    } as unknown as Props;

    render(<SubscriptionConfirmButton {...props} />);
};

describe('SubscriptionConfirmButton', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockApi.mockResolvedValue(undefined);
        mockPollRenewEnabled.mockResolvedValue(true);
        mockCreateSubscriptionRenewEnabledPoller.mockReturnValue(mockPollRenewEnabled);
        vi.mocked(useApi).mockReturnValue(mockApi);
        vi.mocked(usePaymentPollers).mockReturnValue({
            createSubscriptionRenewEnabledPoller: mockCreateSubscriptionRenewEnabledPoller,
        } as unknown as ReturnType<typeof usePaymentPollers>);
    });

    it('turns on renewal of the trial subscription and waits for that subscription', async () => {
        const trial = buildSubscription(
            { planName: PLANS.MAIL, currency: 'EUR', cycle: CYCLE.MONTHLY },
            { ID: 'mail-trial', IsTrial: true }
        );
        const onDone = vi.fn();
        renderButton(trial, onDone);

        fireEvent.click(screen.getByRole('button', { name: 'Add credit card' }));

        await waitFor(() => expect(onDone).toHaveBeenCalled());
        expect(mockApi).toHaveBeenCalledWith({
            url: 'payments/v5/subscription/mail-trial/renew',
            method: 'put',
            data: { RenewalState: Renew.Enabled },
        });
        expect(mockCreateSubscriptionRenewEnabledPoller).toHaveBeenCalledWith('mail-trial');
        expect(mockPollRenewEnabled).toHaveBeenCalled();
    });

    it.each([
        { name: 'a subscription that is not a trial', subscription: buildSubscription(PLANS.MAIL) },
        { name: 'no subscription', subscription: FREE_SUBSCRIPTION },
    ])('shows the submit button for $name', ({ subscription }) => {
        renderButton(subscription);

        expect(screen.getByRole('button', { name: 'Submit' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Add credit card' })).not.toBeInTheDocument();
    });
});
