import { useEffect } from 'react';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { type MockedFunction, vi } from 'vitest';

import { usePaymentFacade } from '@proton/payments-ui/client-extensions/usePaymentFacade';
import { APPS } from '@proton/shared/lib/constants';

import { FreeTrialCardModal } from './FreeTrialCardModal';

vi.mock('@proton/account/user/hooks', () => ({ useUser: () => [{ Currency: 'EUR' }, false] }));

vi.mock('@proton/payments-ui/client-extensions/usePaymentFacade');
const mockUsePaymentFacade = usePaymentFacade as MockedFunction<any>;

vi.mock('@proton/payments-ui/ui/components/ChargebeeWrapper', () => ({
    ChargebeeCreditCardWrapper: ({ onInitialized, layout }: { onInitialized: () => void; layout?: string }) => {
        useEffect(() => onInitialized(), []);
        return <div data-testid="ChargebeeCard" data-layout={layout} />;
    },
}));

vi.mock('./useFreeTrialPlan', () => ({
    useFreeTrialPlan: () => ({
        currency: 'EUR',
        todayPrice: '€0',
        monthlyPrice: '€4.99',
        plusStorageBytes: 16106127360,
        plusAddresses: 10,
        freeStorageBytes: 1073741824,
    }),
}));

let facadeOptions: any;
const mockProcessPaymentToken = vi.fn();

describe('FreeTrialCardModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // Like the real processor, it does not wait for the activation started by `onChargeable`
        mockProcessPaymentToken.mockImplementation(async () => {
            void facadeOptions.onChargeable({}, { chargeablePaymentParameters: { PaymentToken: 'token', v: 5 } });
        });
        mockUsePaymentFacade.mockImplementation((options: any) => {
            facadeOptions = options;
            return {
                methods: {
                    loading: false,
                    isMethodTypeEnabled: () => true,
                    selectMethod: vi.fn(),
                    status: { CountryCode: 'CH' },
                },
                selectedProcessor: { processPaymentToken: mockProcessPaymentToken, meta: { type: 'card' } },
                iframeHandles: {},
                chargebeeCard: {},
                themeCode: 'light',
            };
        });
    });

    const renderModal = (props: Partial<Parameters<typeof FreeTrialCardModal>[0]> = {}) =>
        render(<FreeTrialCardModal open app={APPS.PROTONACCOUNT} onActivate={vi.fn()} onNotNow={vi.fn()} {...props} />);

    it('should show the prices from the plans data and ask for no payment today', () => {
        renderModal();

        screen.getByText('Start your free trial');
        screen.getByText('30 days of Mail Plus, free. €0 today.');
        screen.getByText('Then €4.99/month. Cancel anytime.');
        screen.getByText('Importing in the background.');
        screen.getByText('+ 10 addresses and your own domain');
        expect(mockUsePaymentFacade).toHaveBeenCalledWith(
            expect.objectContaining({ amount: 0, currency: 'EUR', flow: 'add-card' })
        );
    });

    it('uses the expanded Chargebee card layout', () => {
        renderModal();

        expect(screen.getByTestId('ChargebeeCard')).toHaveAttribute('data-layout', 'expanded');
    });

    it('should hand the payment token over when activating', async () => {
        const onActivate = vi.fn().mockResolvedValue(undefined);
        renderModal({ onActivate });

        fireEvent.click(screen.getByTestId('FreeTrialCardModal:activate'));

        await waitFor(() =>
            expect(onActivate).toHaveBeenCalledWith({
                paymentToken: 'token',
                currency: 'EUR',
                billingAddress: { CountryCode: undefined, State: null, ZipCode: null },
            })
        );
        expect(screen.queryByTestId('FreeTrialCardModal:error')).toBeNull();
    });

    it('should show the error and stay open when the activation fails', async () => {
        const onActivate = vi.fn().mockRejectedValue(new Error('nope'));
        renderModal({ onActivate });

        fireEvent.click(screen.getByTestId('FreeTrialCardModal:activate'));

        await screen.findByText("We couldn't start your free trial. Please try again.");
        expect(screen.getByTestId('FreeTrialCardModal:activate')).not.toBeDisabled();
    });

    it('should show an error when the card cannot be verified for an unexpected reason', async () => {
        mockProcessPaymentToken.mockRejectedValue(new Error('network'));
        renderModal();

        fireEvent.click(screen.getByTestId('FreeTrialCardModal:activate'));

        await screen.findByText("We couldn't verify your card. Check the details or try another card.");
    });

    it('should not repeat the error the form or a notification already shows', async () => {
        mockProcessPaymentToken.mockRejectedValue(Object.assign(new Error('declined'), { ignore: true }));
        renderModal();

        fireEvent.click(screen.getByTestId('FreeTrialCardModal:activate'));

        await waitFor(() => expect(mockProcessPaymentToken).toHaveBeenCalled());
        expect(screen.queryByTestId('FreeTrialCardModal:error')).toBeNull();
        expect(screen.getByTestId('FreeTrialCardModal:activate')).not.toBeDisabled();
    });

    it('should not let the user close the modal while the activation is running', async () => {
        const onClose = vi.fn();
        let finishActivation: () => void = () => {};
        const onActivate = vi.fn().mockReturnValue(new Promise<void>((resolve) => (finishActivation = resolve)));
        renderModal({ onActivate, onClose });
        screen.getByTestId('modal:close');

        fireEvent.click(screen.getByTestId('FreeTrialCardModal:activate'));

        await waitFor(() => expect(screen.getByTestId('modal:close')).toBeDisabled());
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(onClose).not.toHaveBeenCalled();
        expect(screen.getByTestId('FreeTrialCardModal:notNow')).toBeDisabled();

        // The activation goes on after the card is verified: no second submit
        expect(screen.getByTestId('FreeTrialCardModal:activate')).toBeDisabled();
        fireEvent.submit(screen.getByTestId('FreeTrialCardModal:activate').closest('form')!);
        expect(mockProcessPaymentToken).toHaveBeenCalledTimes(1);

        finishActivation();
        await waitFor(() => expect(screen.getByTestId('modal:close')).toBeEnabled());
    });

    it('should call onNotNow', () => {
        const onNotNow = vi.fn();
        renderModal({ onNotNow });

        fireEvent.click(screen.getByTestId('FreeTrialCardModal:notNow'));

        expect(onNotNow).toHaveBeenCalled();
    });
});
