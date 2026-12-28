import { render } from '@testing-library/react';

import TextAreaTwo from '../input/TextArea';
import { InputField as InputFieldTwo } from './InputField';

const ComponentWithDefaultTestId = (props: any) => {
    return (
        <div data-testid="foo" {...props}>
            bar
        </div>
    );
};

describe('input field test', () => {
    it('associates a textarea with its label and validation message', () => {
        const { getByRole, getAllByText } = render(
            <InputFieldTwo as={TextAreaTwo} label="Description" error="Description is too long" autoGrow />
        );

        const textarea = getByRole('textbox', { name: 'Description' });
        expect(textarea).toHaveAttribute('aria-invalid', 'true');
        expect(textarea).toHaveAccessibleDescription('Description is too long');
        expect(getAllByText('Description is too long')).toHaveLength(1);
    });

    it('should not override default data-testid', () => {
        const { getByTestId } = render(<InputFieldTwo as={ComponentWithDefaultTestId} />);
        expect(getByTestId('foo')).toBeVisible();
    });

    it('should let data-testid be defined', () => {
        const { getByTestId, queryByTestId } = render(
            <InputFieldTwo data-testid="bar" as={ComponentWithDefaultTestId} />
        );
        expect(getByTestId('bar')).toBeVisible();
        expect(queryByTestId('foo')).toBeNull();
    });
});
