// @vitest-environment jsdom

import { fireEvent, render, screen } from '@testing-library/react';

import { ColorSelector } from './ColorSelector';

const colors = [
    { value: '#5252cc', label: 'Indigo' },
    { value: '#179fd9', label: 'Blue' },
];

it('marks the matching color regardless of case and emits the chosen value', () => {
    const onChange = vi.fn();
    render(<ColorSelector colors={colors} selected="#5252CC" onChange={onChange} />);

    expect(screen.getByRole('radio', { name: 'Indigo' }).closest('label')).toHaveClass('is-selected');
    fireEvent.click(screen.getByRole('radio', { name: 'Blue' }));
    expect(onChange).toHaveBeenCalledWith('#179fd9');
});
