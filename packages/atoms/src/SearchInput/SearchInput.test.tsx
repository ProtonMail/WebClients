import { useState } from 'react';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { SearchInput } from './SearchInput';

const Controlled = () => {
    const [search, setSearch] = useState('');
    return (
        <>
            <SearchInput value={search} onChange={setSearch} delay={200} aria-label="search" />
            <button type="button" onClick={() => setSearch('')}>
                clear
            </button>
        </>
    );
};

describe('<SearchInput />', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const type = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });

    it('shows a search icon without changing the accessible name', () => {
        render(<SearchInput aria-label="Find a contact" />);

        expect(screen.getByRole('searchbox', { name: 'Find a contact' })).toBeInTheDocument();
        expect(screen.getByTestId('input-prefix')).toBeInTheDocument();
    });

    it('updates the text immediately but waits to emit until typing stops', () => {
        const onChange = vi.fn();
        render(<SearchInput aria-label="Search" delay={200} onChange={onChange} />);
        const input = screen.getByRole('searchbox', { name: 'Search' });
        onChange.mockClear();

        type(input, 'a');
        act(() => vi.advanceTimersByTime(150));
        type(input, 'ab');

        act(() => vi.advanceTimersByTime(199));
        expect(input).toHaveValue('ab');
        expect(onChange).not.toHaveBeenCalled();

        act(() => vi.advanceTimersByTime(1));
        expect(onChange).toHaveBeenCalledExactlyOnceWith('ab');
    });

    it('should not drop a character typed while the debounced value is echoed back by the parent', () => {
        render(<Controlled />);
        const input = screen.getByRole('searchbox', { name: 'search' });

        type(input, 'Wil');
        // Debounce fires: the effect emits "Wil" to the parent, which will echo it back through `value`.
        // The next character is typed in the same batch, before the echo is committed.
        act(() => {
            vi.advanceTimersByTime(200);
            type(input, 'Will');
        });
        expect(input).toHaveValue('Will');

        act(() => {
            vi.advanceTimersByTime(200);
        });
        expect(input).toHaveValue('Will');
    });

    it('should still apply a value changed by the parent', () => {
        render(<Controlled />);
        const input = screen.getByRole('searchbox', { name: 'search' });

        type(input, 'William');
        act(() => {
            vi.advanceTimersByTime(200);
        });
        expect(input).toHaveValue('William');

        fireEvent.click(screen.getByText('clear'));
        expect(input).toHaveValue('');
    });
});
