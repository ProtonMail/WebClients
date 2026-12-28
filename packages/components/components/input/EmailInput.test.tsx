import { useState } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';

import EmailInput from './EmailInput';

const ControlledEmailInput = () => {
    const [value, setValue] = useState('invalid');

    return <EmailInput aria-label="Email" value={value} onChange={(event) => setValue(event.currentTarget.value)} />;
};

describe('EmailInput', () => {
    it('shows an accessible error after editing and clears it once the email is valid', () => {
        render(<ControlledEmailInput />);
        const input = screen.getByRole('textbox', { name: 'Email' });

        expect(input).not.toHaveAccessibleDescription();

        fireEvent.change(input, { target: { value: 'still-invalid' } });
        expect(input).toHaveAccessibleDescription('Invalid email address');
        expect(input).toBeInvalid();

        fireEvent.change(input, { target: { value: 'valid@example.test' } });
        expect(input).not.toHaveAccessibleDescription();
        expect(input).toBeValid();
    });

    it('shows an error on submission without editing', () => {
        render(<EmailInput aria-label="Email" value="invalid" readOnly isSubmitted />);
        expect(screen.getByRole('textbox', { name: 'Email' })).toHaveAccessibleDescription('Invalid email address');
    });
});
