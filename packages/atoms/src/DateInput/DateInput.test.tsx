// @vitest-environment jsdom

import { fireEvent, render, screen } from '@testing-library/react';

import { DateInput, DateInputField } from './DateInput';

const initialDate = new Date(2026, 0, 15);
const earlierDate = new Date(2026, 0, 14);

beforeAll(() => {
    vi.stubGlobal(
        'ResizeObserver',
        class {
            observe = vi.fn();
            unobserve = vi.fn();
            disconnect = vi.fn();
        }
    );
});

afterAll(() => {
    vi.unstubAllGlobals();
});

describe.each([
    { name: 'plain date input', Component: DateInput },
    { name: 'date input field', Component: DateInputField },
])('$name', ({ Component }) => {
    it('commits the date selected by typing and pressing Enter', () => {
        const onChange = vi.fn();
        render(<Component value={initialDate} onChange={onChange} aria-label="Date" />);
        const input = screen.getByRole('textbox', { name: 'Date' });

        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: 'Jan 14, 2026' } });
        fireEvent.keyDown(input, { key: 'Enter' });

        expect(onChange).toHaveBeenCalledWith(earlierDate);
    });

    it('rejects dates before the minimum unless the caller handles validation', () => {
        const onChange = vi.fn();
        const { rerender } = render(
            <Component value={initialDate} min={initialDate} onChange={onChange} aria-label="Date" />
        );
        const input = screen.getByRole('textbox', { name: 'Date' });
        const typeEarlierDate = () => {
            fireEvent.focus(input);
            fireEvent.change(input, { target: { value: 'Jan 14, 2026' } });
            fireEvent.blur(input);
        };

        typeEarlierDate();
        expect(onChange).not.toHaveBeenCalled();
        expect(input).toHaveValue('Jan 15, 2026');

        rerender(
            <Component value={initialDate} min={initialDate} onChange={onChange} aria-label="Date" preventValueReset />
        );
        typeEarlierDate();
        expect(onChange).toHaveBeenCalledWith(earlierDate);
    });
});

it('only shows the field error after editing or submitting, unlike the plain input', () => {
    const onChange = vi.fn();
    const { rerender } = render(
        <DateInputField value={initialDate} onChange={onChange} error="Choose another date" aria-label="Date" />
    );
    expect(screen.getByRole('textbox', { name: 'Date' })).toHaveAttribute('aria-invalid', 'false');

    rerender(
        <DateInputField
            value={initialDate}
            onChange={onChange}
            error="Choose another date"
            aria-label="Date"
            isSubmitted
        />
    );
    expect(screen.getByText('Choose another date')).toBeVisible();

    rerender(<DateInput value={initialDate} onChange={onChange} error aria-label="Date" />);
    expect(screen.getByRole('textbox', { name: 'Date' })).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText('Choose another date')).not.toBeInTheDocument();
});
