import { MemoryRouter } from 'react-router-dom';

import { render, screen } from '@testing-library/react';

import DigitalLegacyBanner from './DigitalLegacyBanner';

describe('DigitalLegacyBanner', () => {
    it('explains digital legacy and links to the Emergency access page', () => {
        render(
            <MemoryRouter>
                <DigitalLegacyBanner to="/mail/recovery/emergency-contacts" />
            </MemoryRouter>
        );

        expect(screen.getByText('Make a plan for your digital legacy')).toBeInTheDocument();
        expect(
            screen.getByText(/choose trusted contacts who can securely access your Proton Account when you can't/)
        ).toBeInTheDocument();
        // A labelled link on small screens and an arrow from md up (CSS shows one): both named, both to the same page
        const links = screen.getAllByRole('link', { name: 'Set up emergency access' });
        expect(links).toHaveLength(2);
        links.forEach((link) => expect(link).toHaveAttribute('href', '/mail/recovery/emergency-contacts'));
    });
});
