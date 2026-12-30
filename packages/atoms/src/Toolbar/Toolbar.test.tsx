import { render, screen, within } from '@testing-library/react';

import { Toolbar } from './Toolbar';

describe('Toolbar', () => {
    it('renders a named navigation landmark around its children', () => {
        render(<Toolbar>Calendar actions</Toolbar>);

        expect(within(screen.getByRole('navigation', { name: 'Toolbar' })).getByText('Calendar actions')).toBeVisible();
    });

    it('accepts a more specific landmark label', () => {
        render(<Toolbar aria-label="Calendar actions" />);

        expect(screen.getByRole('navigation', { name: 'Calendar actions' })).toBeVisible();
    });
});
