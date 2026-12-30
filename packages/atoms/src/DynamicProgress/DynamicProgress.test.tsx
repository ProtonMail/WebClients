import { render, screen } from '@testing-library/react';

import { DynamicProgress } from './DynamicProgress';

describe('DynamicProgress', () => {
    it('shows progress and connects the live announcement to the progress bar', () => {
        render(<DynamicProgress id="progress-description" loading value={3} max={10} display="Processing items" />);

        const progress = screen.getByRole('progressbar', { description: 'Processing items' });
        expect(progress).toHaveAttribute('value', '3');
        expect(progress).toHaveAttribute('max', '10');
        expect(progress).toHaveAttribute('aria-describedby', 'progress-description');
        const announcement = screen.getByText('Processing items');
        expect(announcement).toHaveAttribute('aria-live', 'polite');
        expect(announcement).toHaveAttribute('aria-atomic', 'true');
    });

    it.each([
        [true, false, 'progress-bar--success'],
        [false, true, 'progress-bar--warning'],
        [false, false, 'progress-bar--error'],
    ])('uses the expected style for success=%s and partialSuccess=%s', (success, partialSuccess, className) => {
        render(
            <DynamicProgress
                id="progress-description"
                loading={false}
                value={100}
                success={success}
                partialSuccess={partialSuccess}
            />
        );

        expect(screen.getByRole('progressbar')).toHaveClass(className);
    });
});
