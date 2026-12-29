import { useState } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';

import ContactFieldEmail from './ContactFieldEmail';

const ControlledEmail = () => {
    const [property, setProperty] = useState({ uid: 'email', field: 'email', value: 'invalid' });

    return <ContactFieldEmail aria-label="Email" vCardProperty={property} onChange={setProperty} />;
};

describe('ContactFieldEmail', () => {
    it('shows an accessible error after editing and clears it once the email is valid', () => {
        render(<ControlledEmail />);
        const input = screen.getByRole('textbox', { name: 'Email' });

        expect(input).toHaveValue('invalid');
        expect(input).not.toHaveAccessibleDescription();

        fireEvent.change(input, { target: { value: 'still-invalid' } });
        expect(input).toHaveAccessibleDescription('Invalid email address');
        expect(input).toBeInvalid();

        fireEvent.change(input, { target: { value: 'valid@example.test' } });
        expect(input).not.toHaveAccessibleDescription();
        expect(input).toBeValid();
    });

    it('has no error when the address is cleared', () => {
        render(<ControlledEmail />);
        const input = screen.getByRole('textbox', { name: 'Email' });

        fireEvent.change(input, { target: { value: '' } });
        expect(input).toHaveValue('');
        expect(input).not.toHaveAccessibleDescription();
        expect(input).toBeValid();
    });
});
