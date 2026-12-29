import { createRef } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';

import { PasswordInputTwo } from './PasswordInput';

describe('PasswordInputTwo', () => {
    it('starts hidden and toggles visibility on the same input', () => {
        const ref = createRef<HTMLInputElement>();
        render(<PasswordInputTwo aria-label="Password" ref={ref} />);

        const input = screen.getByLabelText('Password');
        const revealButton = screen.getByRole('button', { name: 'Reveal password' });
        expect(ref.current).toBe(input);
        expect(input).toHaveAttribute('type', 'password');
        expect(revealButton).toHaveAttribute('tabindex', '-1');

        fireEvent.click(revealButton);
        expect(input).toHaveAttribute('type', 'text');

        fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
        expect(input).toHaveAttribute('type', 'password');
    });

    it('supports starting visible and rendering an additional suffix', () => {
        render(<PasswordInputTwo aria-label="Password" defaultType="text" suffix={<span>Optional</span>} />);

        expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
        expect(screen.getByRole('button', { name: 'Hide password' })).toBeInTheDocument();
        expect(screen.getByText('Optional')).toBeInTheDocument();
    });

    it('disables both the input and the reveal control', () => {
        render(<PasswordInputTwo aria-label="Password" disabled />);

        expect(screen.getByLabelText('Password')).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Reveal password' })).toBeDisabled();
    });
});
