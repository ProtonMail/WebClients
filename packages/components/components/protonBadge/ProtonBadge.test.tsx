import { render } from '@testing-library/react';

import ProtonBadge from './ProtonBadge';

const tooltipRender = vi.fn();

vi.mock('@proton/atoms/Tooltip/Tooltip', () => ({
    Tooltip: ({ children }: any) => {
        tooltipRender();
        return children;
    },
}));

describe('ProtonBadge', () => {
    it('does not re-render with identical props', () => {
        const { rerender } = render(<ProtonBadge text="a" tooltipText="b" />);
        rerender(<ProtonBadge text="a" tooltipText="b" />);
        expect(tooltipRender).toHaveBeenCalledTimes(1);
    });
});
