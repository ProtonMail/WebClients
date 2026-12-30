import { render, screen, within } from '@testing-library/react';

import { StripedItem } from './StripedItem';
import { StripedList } from './StripedList';

describe('StripedList', () => {
    it.each([
        [undefined, 'even:bg-weak'],
        ['even', 'even:bg-weak'],
        ['odd', 'odd:bg-weak'],
    ] as const)('uses %s stripe parity and keeps list semantics', (alternate, stripeClass) => {
        render(
            <StripedList alternate={alternate} className="custom-list">
                {false}
                <StripedItem left="1" className="custom-item">
                    First
                </StripedItem>
                <StripedItem left="2">Second</StripedItem>
            </StripedList>
        );

        const list = screen.getByRole('list');
        const items = within(list).getAllByRole('listitem');
        expect(list).toHaveClass(stripeClass, 'custom-list');
        expect(items).toHaveLength(2);
        expect(items[0]).toHaveClass('px-3', 'py-2', 'custom-item');
        expect(items[0]).toHaveTextContent('First');
    });

    it.each([false, true])('shows the tooltip trigger with right alignment set to %s', (rightAlignedTooltip) => {
        render(
            <StripedList>
                <StripedItem left="1" tooltip="Details" rightAlignedTooltip={rightAlignedTooltip}>
                    First
                </StripedItem>
            </StripedList>
        );

        const item = screen.getByRole('listitem');
        const trigger = within(item).getByRole('button', { name: /details/i });
        const label = within(item).getByText('First');
        expect(label.parentElement?.contains(trigger)).toBe(!rightAlignedTooltip);
    });
});
