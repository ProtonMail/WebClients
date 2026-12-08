import { render } from '@testing-library/react';

import ItemUnread from './ItemUnread';

const tooltipRender = vi.fn();

vi.mock('@proton/atoms/Tooltip/Tooltip', () => ({
    Tooltip: ({ children }: any) => {
        tooltipRender();
        return children;
    },
}));

vi.mock('../../helpers/elements', async (importOriginal) => ({
    ...(await importOriginal<any>()),
    isUnread: () => true,
}));

describe('ItemUnread', () => {
    it('does not re-render with identical props', () => {
        const element = { ID: '1' } as any;
        const { rerender } = render(<ItemUnread element={element} labelID="0" />);
        expect(tooltipRender).toHaveBeenCalledTimes(1);
        rerender(<ItemUnread element={element} labelID="0" />);
        expect(tooltipRender).toHaveBeenCalledTimes(1);
    });
});
