import { render, screen } from '@testing-library/react';

import { OpenLinkModal } from './OpenLinkModal';

beforeAll(() => {
    const style = document.createElement('style');
    style.textContent = 'dialog { display: block; }';
    document.head.appendChild(style);
});

describe('OpenLinkModal', () => {
    it('names and describes the dialog with its title and message', () => {
        render(<OpenLinkModal link="https://example.com" onClose={vi.fn()} />);

        expect(screen.getByRole('dialog', { name: 'Open external link' })).toHaveAccessibleDescription(
            'You’re about to open a link in a new tab. Make sure you trust the website before continuing.'
        );
    });
});
