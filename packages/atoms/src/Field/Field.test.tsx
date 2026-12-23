import { render, screen } from '@testing-library/react';

import { Field } from './Field';

describe('Field', () => {
    it('wraps its children and preserves the optional class name', () => {
        render(
            <Field className="w-auto">
                <span>Field content</span>
            </Field>
        );

        expect(screen.getByText('Field content').parentElement).toHaveClass('field-container', 'w-auto');
    });
});
