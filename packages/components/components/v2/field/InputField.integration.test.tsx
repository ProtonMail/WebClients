import { render } from '@testing-library/react';

import { Form } from '@proton/atoms/Form/Form';
import { InputField } from '@proton/atoms/InputField/InputField';
import { TextArea } from '@proton/atoms/TextArea/TextArea';

describe('InputField integration', () => {
    it('associates a textarea with its label and validation message', () => {
        const { getByRole, getAllByText } = render(
            <InputField as={TextArea} label="Description" error="Description is too long" autoGrow />
        );

        const textarea = getByRole('textbox', { name: 'Description' });
        expect(textarea).toHaveAttribute('aria-invalid', 'true');
        expect(textarea).toHaveAccessibleDescription('Description is too long');
        expect(getAllByText('Description is too long')).toHaveLength(1);
    });

    it('inherits dense styling from Form', () => {
        const { getByText } = render(
            <Form dense>
                <InputField label="Name" assistiveText="Use your full name" />
            </Form>
        );

        expect(getByText('Use your full name')).toHaveClass('sr-only');
    });
});
