// @vitest-environment jsdom

import { fireEvent, render, screen, within } from '@testing-library/react';

import { ColorPicker } from './ColorPicker';

it('offers the same palette inline and from the dropdown', () => {
    const onChange = vi.fn();
    const { rerender } = render(<ColorPicker layout="inline" onChange={onChange} />);
    const inlineOptions = within(screen.getByRole('list', { name: 'Colors' })).getAllByRole('radio');
    const inlineValues = inlineOptions.map((option) => option.getAttribute('value'));

    rerender(<ColorPicker layout="dropdown" onChange={onChange} />);
    expect(screen.queryByRole('list', { name: 'Colors' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button'));

    const dropdownOptions = within(screen.getByRole('list', { name: 'Colors' })).getAllByRole('radio');
    expect(dropdownOptions.map((option) => option.getAttribute('value'))).toEqual(inlineValues);
    fireEvent.click(dropdownOptions[1]);
    expect(onChange).toHaveBeenCalledWith(inlineValues[1]);
});
