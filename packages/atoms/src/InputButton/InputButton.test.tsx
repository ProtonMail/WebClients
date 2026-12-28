import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { InputButton } from './InputButton';

describe('InputButton', () => {
    it('toggles a checkbox by clicking its label or pressing Space', async () => {
        const user = userEvent.setup();
        render(<InputButton id="monday">Monday</InputButton>);

        const checkbox = screen.getByRole('checkbox', { name: 'Monday' });
        await user.click(screen.getByText('Monday'));
        expect(checkbox).toBeChecked();
        expect(checkbox).toHaveFocus();

        await user.keyboard(' ');
        expect(checkbox).not.toBeChecked();
    });

    it('selects only one radio with the same name', async () => {
        const user = userEvent.setup();
        render(
            <>
                <InputButton type="radio" name="color" value="red" defaultChecked>
                    Red
                </InputButton>
                <InputButton type="radio" name="color" value="blue">
                    Blue
                </InputButton>
            </>
        );

        await user.click(screen.getByText('Blue'));
        expect(screen.getByRole('radio', { name: 'Blue' })).toBeChecked();
        expect(screen.getByRole('radio', { name: 'Red' })).not.toBeChecked();
    });
});
