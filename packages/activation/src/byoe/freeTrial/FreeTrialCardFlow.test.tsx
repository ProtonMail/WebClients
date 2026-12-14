import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

import { APPS } from '@proton/shared/lib/constants';

import { FreeTrialCardFlow } from './FreeTrialCardFlow';

vi.mock('./FreeTrialCardModal', () => ({
    FreeTrialCardModal: ({ onActivate, onNotNow }: any) => (
        <div data-testid="CardModal">
            <button onClick={() => onActivate({ paymentToken: 'token', currency: 'EUR' }).catch(() => {})}>
                activate
            </button>
            <button onClick={onNotNow}>not now</button>
        </div>
    ),
}));

vi.mock('./useFreeTrialPlan', () => ({ useFreeTrialPlan: () => ({ monthlyPrice: '€4.99' }) }));

describe('FreeTrialCardFlow', () => {
    const renderFlow = (props = {}) => {
        const handlers = {
            onActivate: vi.fn().mockResolvedValue({ trialEndDate: new Date(2027, 1, 9) }),
            onClose: vi.fn(),
            onCreateAddress: vi.fn(),
            onGoToInbox: vi.fn(),
        };
        render(<FreeTrialCardFlow app={APPS.PROTONACCOUNT} open {...handlers} {...props} />);
        return handlers;
    };

    it('should start on the card modal and close with not now', () => {
        const { onClose } = renderFlow();

        screen.getByTestId('CardModal');
        fireEvent.click(screen.getByText('not now'));

        expect(onClose).toHaveBeenCalled();
    });

    it('should show the success modal with the end date once the trial is active', async () => {
        const { onActivate } = renderFlow();

        fireEvent.click(screen.getByText('activate'));

        await screen.findByTestId('EasySwitch:FreeTrialSuccessModal');
        expect(onActivate).toHaveBeenCalledWith({ paymentToken: 'token', currency: 'EUR' });
        screen.getByText('Free until Feb 9, 2027');
        screen.getByText('Then €4.99/month. Cancel anytime.');
        expect(screen.queryByTestId('CardModal')).toBeNull();
    });

    it('should call the handlers of the success modal', async () => {
        const { onCreateAddress, onGoToInbox } = renderFlow();
        fireEvent.click(screen.getByText('activate'));
        await screen.findByTestId('EasySwitch:FreeTrialSuccessModal');

        fireEvent.click(screen.getByTestId('FreeTrialSuccessModal:createAddress'));
        fireEvent.click(screen.getByTestId('FreeTrialSuccessModal:goToInbox'));

        await waitFor(() => {
            expect(onCreateAddress).toHaveBeenCalled();
            expect(onGoToInbox).toHaveBeenCalled();
        });
    });

    it('should stay on the card modal when the activation fails', async () => {
        const onActivate = vi.fn().mockRejectedValue(new Error('nope'));
        renderFlow({ onActivate });

        fireEvent.click(screen.getByText('activate'));

        await waitFor(() => expect(onActivate).toHaveBeenCalled());
        screen.getByTestId('CardModal');
        expect(screen.queryByTestId('EasySwitch:FreeTrialSuccessModal')).toBeNull();
    });
});
