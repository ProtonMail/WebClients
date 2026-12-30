import { useRef } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';

import { TableRowSticky } from './TableRowSticky';

const ScrollableTable = () => {
    const scrollAreaRef = useRef<HTMLDivElement>(null);

    return (
        <section aria-label="Scroll area" ref={scrollAreaRef}>
            <table>
                <thead>
                    <TableRowSticky scrollAreaRef={scrollAreaRef} className="custom-row">
                        <th scope="col">Name</th>
                    </TableRowSticky>
                </thead>
            </table>
        </section>
    );
};

describe('TableRowSticky', () => {
    it('keeps table semantics and updates the top-of-scroll class', () => {
        render(<ScrollableTable />);

        const scrollArea = screen.getByRole('region', { name: 'Scroll area' });
        const row = screen.getByRole('row', { name: 'Name' });
        expect(row).toHaveClass('simple-table-sticky-row', 'simple-table-sticky-row--is-on-top', 'custom-row');
        expect(screen.getByRole('columnheader', { name: 'Name' })).toBeInTheDocument();

        scrollArea.scrollTop = 40;
        fireEvent.scroll(scrollArea);
        expect(row).not.toHaveClass('simple-table-sticky-row--is-on-top');

        scrollArea.scrollTop = 0;
        fireEvent.scroll(scrollArea);
        expect(row).toHaveClass('simple-table-sticky-row--is-on-top');
    });
});
