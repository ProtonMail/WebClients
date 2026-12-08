import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { TokenRevealModal } from './TokenRevealModal';

const createNotification = vi.fn();
const originalClipboard = navigator.clipboard;
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification }) }));

const setup = (writeText: () => Promise<void> = vi.fn().mockResolvedValue(undefined)) => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const onClose = vi.fn();
    render(<TokenRevealModal token="secret-token" onClose={onClose} />);
    return { onClose };
};

const copiedLabel = () => screen.getByText('Copied!');

afterEach(() => {
    Object.defineProperty(navigator, 'clipboard', { value: originalClipboard, configurable: true });
});

describe('TokenRevealModal', () => {
    beforeEach(() => {
        createNotification.mockClear();
    });

    it('is a modal dialog named by its title', () => {
        setup();

        expect(screen.getByRole('dialog', { name: 'Your new API key' })).toHaveAttribute('aria-modal', 'true');
    });

    it('moves focus to the copy button when it opens', () => {
        setup();

        expect(screen.getByRole('button', { name: 'Copy API key' })).toHaveFocus();
    });

    it('stays open on a backdrop click and on Escape', () => {
        const { onClose } = setup();

        fireEvent.click(document.querySelector('.api-keys-token-reveal-overlay')!);
        fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

        expect(onClose).not.toHaveBeenCalled();
    });

    it('closes from the Close button', () => {
        const { onClose } = setup();

        fireEvent.click(screen.getByText('Close'));

        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('confirms the copy once the clipboard write succeeds', async () => {
        setup();

        fireEvent.click(screen.getByText('Copy API key'));

        await waitFor(() => expect(copiedLabel()).toHaveClass('api-keys-token-copied--visible'));
        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledWith({ text: 'API key copied to clipboard' });
    });

    it('reports an error and no copy when the clipboard write fails', async () => {
        setup(vi.fn().mockRejectedValue(new Error('denied')));

        fireEvent.click(screen.getByText('Copy API key'));

        await waitFor(() =>
            expect(createNotification).toHaveBeenCalledWith({ type: 'error', text: 'Could not copy to clipboard' })
        );
        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(copiedLabel()).not.toHaveClass('api-keys-token-copied--visible');
    });
});
