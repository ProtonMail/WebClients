import { render, screen } from '@testing-library/react';

import { Meter } from './Meter';

describe('<Meter />', () => {
    it('is named by its label, with its value and range', () => {
        render(<Meter label="Storage used" value={40} />);

        const meter = screen.getByRole('meter', { name: 'Storage used' });
        expect(meter).toHaveAttribute('aria-valuenow', '40');
        expect(meter).toHaveAttribute('aria-valuemin', '0');
        expect(meter).toHaveAttribute('aria-valuemax', '100');
    });

    it('is named by aria-labelledby over its label', () => {
        render(
            <>
                <span id="meter-label">Current load</span>
                <Meter label="Storage used" aria-labelledby="meter-label" value={40} />
            </>
        );

        expect(screen.getByRole('meter', { name: 'Current load' })).toBeInTheDocument();
    });

    it('is named by aria-label over its label', () => {
        render(<Meter label="Storage used" aria-label="Current load" value={40} />);

        expect(screen.getByRole('meter', { name: 'Current load' })).toBeInTheDocument();
    });
});
