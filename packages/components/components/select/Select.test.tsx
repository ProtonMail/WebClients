import { fireEvent, render, screen } from '@testing-library/react';

import Select from './Select';

describe('Select', () => {
    it('shows the validation message after the selection changes', () => {
        const onChange = vi.fn();

        render(
            <Select
                aria-label="Choose an option"
                options={[
                    { value: 'a', text: 'First' },
                    { value: 'b', text: 'Second' },
                ]}
                error="Select a valid option"
                onChange={onChange}
            />
        );
        expect(screen.queryByText('Select a valid option')).not.toBeInTheDocument();

        fireEvent.change(screen.getByLabelText('Choose an option'), { target: { value: 'b' } });

        expect(onChange).toHaveBeenCalledOnce();
        expect(screen.getByText('Select a valid option')).toBeInTheDocument();
    });
});
