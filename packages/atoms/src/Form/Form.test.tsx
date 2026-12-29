import { fireEvent, render, screen } from '@testing-library/react';

import { InputField } from '../InputField/InputField';
import { Form } from './Form';
import { useFormErrors } from './useFormErrors';

describe('Form', () => {
    it('passes the dense setting to input fields', () => {
        render(
            <Form dense>
                <InputField label="Name" />
            </Form>
        );

        expect(screen.getByRole('textbox', { name: 'Name' }).closest('.field-two--dense')).toBeInTheDocument();
    });

    it('prevents native submission before calling the submit handler', () => {
        const onSubmit = vi.fn((event: React.FormEvent<HTMLFormElement>) => {
            expect(event.defaultPrevented).toBe(true);
        });

        render(<Form aria-label="Profile" onSubmit={onSubmit} />);

        const form = screen.getByRole('form', { name: 'Profile' });
        expect(form).toHaveAttribute('method', 'post');
        fireEvent.submit(form);
        expect(onSubmit).toHaveBeenCalledOnce();
    });

    it('shows errors on submit, scrolls to the first invalid field, and clears errors on reset', () => {
        const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});

        const Example = () => {
            const { validator, onFormSubmit, reset } = useFormErrors();

            return (
                <Form aria-label="Profile" onSubmit={(event) => onFormSubmit(event.currentTarget)}>
                    <InputField label="Name" error={validator(['Enter a name'])} />
                    <InputField label="City" error={validator(['Enter a city'])} />
                    <button type="button" onClick={reset}>
                        Reset validation
                    </button>
                </Form>
            );
        };

        try {
            render(<Example />);
            expect(screen.queryByText('Enter a name')).not.toBeInTheDocument();

            fireEvent.submit(screen.getByRole('form', { name: 'Profile' }));

            expect(screen.getByText('Enter a name')).toBeInTheDocument();
            expect(screen.getByText('Enter a city')).toBeInTheDocument();
            expect(scrollIntoView).toHaveBeenCalledOnce();
            expect(scrollIntoView.mock.contexts[0]).toBe(
                screen.getByRole('textbox', { name: 'Name' }).closest('.field-two--invalid')
            );

            fireEvent.click(screen.getByRole('button', { name: 'Reset validation' }));
            expect(screen.queryByText('Enter a name')).not.toBeInTheDocument();
            expect(screen.queryByText('Enter a city')).not.toBeInTheDocument();
        } finally {
            scrollIntoView.mockRestore();
        }
    });
});
