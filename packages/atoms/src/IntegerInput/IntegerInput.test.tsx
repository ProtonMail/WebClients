import { useState } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';

import { IntegerInput } from './IntegerInput';

describe('IntegerInput', () => {
    it('reports the integer part of a decimal input', () => {
        const ControlledInput = () => {
            const [value, setValue] = useState<number | undefined>(3);
            return <IntegerInput aria-label="Count" value={value} onChange={setValue} />;
        };
        render(<ControlledInput />);

        const input = screen.getByRole('spinbutton', { name: 'Count' });
        fireEvent.input(input, { target: { value: '7.9' } });

        expect(input).toHaveValue(7);
    });

    it('keeps the previous value when input is outside the bounds', () => {
        const onChange = vi.fn();
        render(<IntegerInput aria-label="Count" value={3} min={1} max={5} step={2} onChange={onChange} />);

        const input = screen.getByRole('spinbutton', { name: 'Count' });
        expect(input).toHaveAttribute('step', '2');

        fireEvent.input(input, { target: { value: '0' } });
        expect(input).toHaveValue(3);

        fireEvent.input(input, { target: { value: '6' } });
        expect(input).toHaveValue(3);
        expect(onChange).not.toHaveBeenCalled();
    });

    it('reports undefined when the user clears the input', () => {
        const onChange = vi.fn();
        render(<IntegerInput aria-label="Count" value={3} onChange={onChange} />);

        fireEvent.input(screen.getByRole('spinbutton', { name: 'Count' }), { target: { value: '' } });

        expect(onChange).toHaveBeenCalledWith(undefined);
    });

    it('shows the error when the containing form has been submitted', () => {
        const onChange = vi.fn();
        const { rerender } = render(
            <IntegerInput aria-label="Count" value={undefined} onChange={onChange} error="Enter a count" />
        );

        expect(screen.queryByText('Enter a count')).not.toBeInTheDocument();

        rerender(
            <IntegerInput aria-label="Count" value={undefined} onChange={onChange} error="Enter a count" isSubmitted />
        );

        expect(screen.getByText('Enter a count')).toBeInTheDocument();
    });
});
