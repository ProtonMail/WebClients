import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { OpenLinkModal } from './OpenLinkModal';

beforeAll(() => {
    const style = document.createElement('style');
    style.textContent = 'dialog { display: block; }';
    document.head.appendChild(style);
});

describe('OpenLinkModal', () => {
    it('names the dialog with its title and describes it with the message then the link', () => {
        render(<OpenLinkModal link="https://example.com" onClose={vi.fn()} />);

        expect(screen.getByRole('dialog', { name: 'Open external link' })).toHaveAccessibleDescription(
            'This link opens in a new tab. Only continue if you trust the site. https://example.com'
        );
    });

    it('has no close button and closes on Escape', async () => {
        const onClose = vi.fn();
        render(<OpenLinkModal link="https://example.com" onClose={onClose} />);

        expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();

        await userEvent.keyboard('{Escape}');

        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
