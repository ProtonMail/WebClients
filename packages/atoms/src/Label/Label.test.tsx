import { render, screen } from '@testing-library/react';

import { Label } from './Label';

describe('Label', () => {
    it('associates the label with its input and preserves native props and classes', () => {
        render(
            <>
                <Label htmlFor="display-name" className="label--small" title="Shown on your profile">
                    Display name
                </Label>
                <input id="display-name" />
            </>
        );

        expect(screen.getByRole('textbox', { name: 'Display name' })).toHaveAttribute('id', 'display-name');
        expect(screen.getByText('Display name')).toHaveClass('label', 'label--small');
        expect(screen.getByText('Display name')).toHaveAttribute('title', 'Shown on your profile');
    });
});
