import { useState } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';

import { Autocomplete } from './Autocomplete';

const options = ['Geneva', 'Genoa', 'Zurich'];

const Example = ({ onSelect }: { onSelect: (value: string) => void }) => {
    const [value, setValue] = useState('');

    return (
        <Autocomplete
            id="city"
            aria-label="City"
            value={value}
            onChange={setValue}
            onSelect={onSelect}
            options={options}
            getData={(option) => option}
        />
    );
};

const type = (value: string) => {
    const input = screen.getByRole('textbox', { name: 'City' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value } });
    return input;
};

describe('Autocomplete', () => {
    it('only lists the options matching the input', () => {
        render(<Example onSelect={vi.fn()} />);

        type('gen');

        expect(screen.getByTitle('Geneva')).toBeInTheDocument();
        expect(screen.getByTitle('Genoa')).toBeInTheDocument();
        expect(screen.queryByTitle('Zurich')).toBeNull();
    });

    it('selects an option with the keyboard', () => {
        const onSelect = vi.fn();
        render(<Example onSelect={onSelect} />);
        const input = type('gen');

        fireEvent.keyDown(input, { key: 'ArrowDown' });
        fireEvent.keyDown(input, { key: 'Enter' });

        expect(onSelect).toHaveBeenCalledWith('Genoa');
    });
});
