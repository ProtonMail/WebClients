import { render } from '@testing-library/react';

import { ProgressRing } from './ProgressRing';

const getCircles = (container: HTMLElement) => {
    const [track, arc] = Array.from(container.querySelectorAll('circle'));
    return { track, arc };
};

describe('<ProgressRing />', () => {
    it('fills the arc to the given percentage', () => {
        const { container } = render(<ProgressRing progress={42} />);
        const { track, arc } = getCircles(container);

        expect(track).toHaveClass('progress-ring-track');
        expect(arc).toHaveAttribute('stroke-dasharray', '42, 100');
        expect(arc).toHaveAttribute('stroke-linecap', 'butt');
    });

    it('sizes the svg and keeps the default thickness to the stylesheet', () => {
        const { container } = render(<ProgressRing progress={10} size={20} />);
        const svg = container.querySelector('svg');
        const { arc } = getCircles(container);

        expect(svg).toHaveAttribute('width', '20');
        expect(svg).toHaveAttribute('height', '20');
        expect(arc).toHaveAttribute('r', '15.91549431');
        expect(arc.style.strokeWidth).toBe('');
    });

    it('converts a pixel stroke width to viewbox units and keeps the ring inside the viewbox', () => {
        const { container } = render(<ProgressRing progress={10} size={16} strokeWidth={2} />);
        const { track, arc } = getCircles(container);
        const stroke = (2 * 35.83098862) / 16;

        for (const circle of [track, arc]) {
            expect(Number(circle.style.strokeWidth)).toBeCloseTo(stroke);
            expect(Number(circle.getAttribute('r'))).toBeCloseTo((35.83098862 - stroke) / 2);
        }
    });

    it('rounds the arc ends', () => {
        const { container } = render(<ProgressRing progress={10} rounded />);

        expect(getCircles(container).arc).toHaveAttribute('stroke-linecap', 'round');
    });

    it('adds a modifier for every tone but the default', () => {
        const { container, rerender } = render(<ProgressRing progress={10} className="extra" />);
        const svg = container.querySelector('svg');

        expect(svg).toHaveAttribute('class', 'progress-ring extra');

        rerender(<ProgressRing progress={10} tone="danger" />);
        expect(svg).toHaveClass('progress-ring', 'progress-ring--danger');
    });

    it('draws children over the ring', () => {
        const { container } = render(
            <ProgressRing progress={10}>
                <rect className="progress-ring-label" />
            </ProgressRing>
        );

        expect(container.querySelector('svg > rect.progress-ring-label')).not.toBeNull();
    });
});
