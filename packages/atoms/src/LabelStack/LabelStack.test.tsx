import { fireEvent, render, screen } from '@testing-library/react';

import { LabelStack } from './LabelStack';

const labels = [{ name: 'electron' }, { name: 'muon' }, { name: 'tau' }];

describe('LabelStack', () => {
    it('collapses the labels above maxNumber into a counter', () => {
        render(<LabelStack labels={labels} maxNumber={1} />);

        expect(screen.getByText('electron')).toBeInTheDocument();
        expect(screen.queryByText('muon')).toBeNull();
        expect(screen.getByTestId('label-stack:labels-overflow')).toHaveTextContent('+2');
    });

    it('calls onClick when a label is clicked', () => {
        const onClick = vi.fn();
        render(<LabelStack labels={[{ name: 'electron', onClick }]} />);

        fireEvent.click(screen.getByRole('button', { name: 'electron' }));

        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('opens a menu to remove a label when showDropDown is set', () => {
        const onClick = vi.fn();
        const onDelete = vi.fn();
        render(<LabelStack labels={[{ name: 'electron', onClick, onDelete }]} showDropDown />);

        fireEvent.click(screen.getByRole('button', { name: 'electron' }));
        fireEvent.click(screen.getByTestId('label-item:dropdown--remove-label'));

        expect(onDelete).toHaveBeenCalledTimes(1);
        expect(onClick).not.toHaveBeenCalled();
    });
});
