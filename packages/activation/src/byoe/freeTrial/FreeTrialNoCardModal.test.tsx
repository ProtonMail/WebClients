import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

import { FreeTrialNoCardModal } from './FreeTrialNoCardModal';

vi.mock('./useFreeTrialPlan', () => ({
    useFreeTrialPlan: () => ({ todayPrice: '€0', monthlyPrice: '€4.99' }),
}));

describe('FreeTrialNoCardModal', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(2026, 11, 10));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const renderModal = (props = {}) => {
        const handlers = {
            onActivate: vi.fn().mockResolvedValue(undefined),
            onNotNow: vi.fn(),
            onClose: vi.fn(),
        };
        render(<FreeTrialNoCardModal open {...handlers} {...props} />);
        return handlers;
    };

    it('should show the reminder 7 days before the end of the trial, two months from today', () => {
        renderModal();

        screen.getByText('2 months of Mail Plus, free. €0 today.');
        screen.getByText('Today');
        screen.getByText('Feb 3, 2027');
        screen.getByText('Feb 10, 2027');
        screen.getByText('Nothing to cancel. Upgrade anytime.');
    });

    it('should activate the trial and not now should close', async () => {
        const { onActivate, onNotNow } = renderModal();

        fireEvent.click(screen.getByTestId('FreeTrialNoCardModal:activate'));
        await waitFor(() => expect(onActivate).toHaveBeenCalledTimes(1));

        fireEvent.click(screen.getByTestId('FreeTrialNoCardModal:notNow'));
        expect(onNotNow).toHaveBeenCalled();
    });

    it('should show the error when the activation fails', async () => {
        renderModal({
            onActivate: vi.fn().mockRejectedValue(new Error('nope')),
        });

        fireEvent.click(screen.getByTestId('FreeTrialNoCardModal:activate'));

        await screen.findByText("We couldn't start your free trial. Please try again.");
    });
});
