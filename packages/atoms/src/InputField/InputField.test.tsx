import { fireEvent, render } from '@testing-library/react';

import { InputField } from './InputField';

const ComponentWithDefaultTestId = (props: any) => {
    return (
        <div data-testid="foo" {...props}>
            bar
        </div>
    );
};

describe('input field test', () => {
    it('associates the default input with its label and validation message', () => {
        const { getByRole } = render(<InputField label="Name" error="Name is required" />);

        const input = getByRole('textbox', { name: 'Name' });
        expect(input).toHaveAttribute('aria-invalid', 'true');
        expect(input).toHaveAccessibleDescription('Name is required');
    });

    it('forwards clicks on assistive text to the label', () => {
        const { getByText } = render(<InputField label="Name" assistiveText={<span>Use your full name</span>} />);
        const label = getByText('Name').closest('label');
        const onLabelClick = vi.fn();
        label?.addEventListener('click', onLabelClick);

        fireEvent.click(getByText('Use your full name'));

        expect(onLabelClick).toHaveBeenCalledOnce();
    });

    it('should not override default data-testid', () => {
        const { getByTestId } = render(<InputField as={ComponentWithDefaultTestId} />);
        expect(getByTestId('foo')).toBeVisible();
    });

    it('should let data-testid be defined', () => {
        const { getByTestId, queryByTestId } = render(<InputField data-testid="bar" as={ComponentWithDefaultTestId} />);
        expect(getByTestId('bar')).toBeVisible();
        expect(queryByTestId('foo')).toBeNull();
    });
});
