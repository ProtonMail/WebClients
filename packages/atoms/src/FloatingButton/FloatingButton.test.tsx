import { createRef } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';

import { FloatingButton } from './FloatingButton';

describe('FloatingButton', () => {
    it('keeps the floating styles and button defaults and forwards the ref and click handler', () => {
        const ref = createRef<HTMLButtonElement>();
        const onClick = vi.fn();
        render(
            <FloatingButton ref={ref} className="custom-fab" onClick={onClick}>
                Create
            </FloatingButton>
        );

        const button = screen.getByRole('button', { name: 'Create' });
        expect(button).toBe(ref.current);
        expect(button).toHaveAttribute('type', 'button');
        expect(button).toHaveClass('fab', 'flex', 'custom-fab');
        fireEvent.click(button);
        expect(onClick).toHaveBeenCalledTimes(1);
    });
});
