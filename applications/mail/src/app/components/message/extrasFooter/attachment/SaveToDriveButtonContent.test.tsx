import { render } from '@testing-library/react';

import SaveToDriveButtonContent, { getSavingToDriveTitle, getShownPercentage } from './SaveToDriveButtonContent';

const getRingArc = (container: HTMLElement) => {
    return container.querySelector('svg.progress-ring .progress-ring-arc');
};

describe('SaveToDriveButtonContent', () => {
    it.each([
        ['NaN', NaN, undefined],
        ['Infinity', Infinity, undefined],
        ['below 0', -5, 0],
        ['above 100', 150, 100],
        ['a fraction, rounded down', 99.6, 99],
        ['0, kept as a number', 0, 0],
    ])('shows the right percentage for %s', (_, percentage, expected) => {
        expect(getShownPercentage(percentage)).toBe(expected);
    });

    it('shows the spinner while the percentage is unknown', () => {
        const { container, getByTestId } = render(<SaveToDriveButtonContent saving logoSize={5} />);

        getByTestId('circle-loader');
        expect(getRingArc(container)).toBe(null);
    });

    it('shows a ring filled to the percentage', () => {
        const { container, queryByTestId } = render(<SaveToDriveButtonContent saving percentage={42.7} logoSize={5} />);

        expect(getRingArc(container)).toHaveAttribute('stroke-dasharray', '42, 100');
        expect(queryByTestId('circle-loader')).toBe(null);
    });

    it('shows 0% as a ring, not the spinner', () => {
        const { container, queryByTestId } = render(<SaveToDriveButtonContent saving percentage={0} logoSize={5} />);

        expect(getRingArc(container)).toHaveAttribute('stroke-dasharray', '0, 100');
        expect(queryByTestId('circle-loader')).toBe(null);
    });

    it('names the saving state with and without a percentage', () => {
        expect(getSavingToDriveTitle()).toBe('Saving to Proton Drive…');
        expect(getSavingToDriveTitle(42.7)).toBe('Saving to Proton Drive… 42%');
    });
});
