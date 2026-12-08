import { useSelector } from 'react-redux';

import { fireEvent, render, screen } from '@testing-library/react';
import type { Mock } from 'vitest';

import { useEmailSuggestions } from './useEmailSuggestions';

vi.mock('react-redux', () => ({ useSelector: vi.fn() }));

const ACCOUNT_EMAIL = 'eric.norbert@proton.me';
const mockUseSelector = vi.mocked(useSelector);

/** Stands in for the field: the hook's anchor wrapping the input, the way
 * `InputField` wires `rootRef` around it. */
const Harness = ({ disabled = false }: { disabled?: boolean }) => {
    const suggestions = useEmailSuggestions('', vi.fn(), { disabled });

    return (
        <div ref={suggestions.anchorRef}>
            <input data-testid="email" readOnly {...suggestions.inputProps} />
            <span data-testid="open">{String(suggestions.isOpen)}</span>
            <span data-testid="active">{suggestions.activeIndex}</span>
        </div>
    );
};

const openState = () => screen.getByTestId('open').textContent;
const activeIndex = () => screen.getByTestId('active').textContent;

describe('useEmailSuggestions keydown wiring', () => {
    /** Stands in for the `ModalTwo` dialog, which handles `Escape` with a
     * bubble listener on an ancestor of the field. */
    let dialog: Mock;

    beforeEach(() => {
        vi.clearAllMocks();
        mockUseSelector.mockReturnValue({ Email: ACCOUNT_EMAIL });
        dialog = vi.fn();
        document.body.addEventListener('keydown', dialog);
    });

    afterEach(() => document.body.removeEventListener('keydown', dialog));

    test('keys dispatched on the input reach the listener on the container', () => {
        render(<Harness />);
        const input = screen.getByTestId('email');

        fireEvent.focus(input);
        expect(openState()).toBe('true');

        fireEvent.keyDown(input, { key: 'ArrowDown' });
        expect(activeIndex()).toBe('0');
    });

    test('`Escape` is handled and never reaches the surrounding dialog', () => {
        render(<Harness />);
        const input = screen.getByTestId('email');

        fireEvent.focus(input);
        fireEvent.keyDown(input, { key: 'Escape' });

        expect(openState()).toBe('false');
        expect(dialog).not.toHaveBeenCalled();
    });

    test('keys it does not handle still bubble to the dialog', () => {
        /** Guards the test above: proves the spy fires when nothing stops it */
        render(<Harness />);
        const input = screen.getByTestId('email');

        fireEvent.focus(input);
        fireEvent.keyDown(input, { key: 'a' });

        expect(dialog).toHaveBeenCalled();
    });

    test('`Escape` bubbles through while suggestions are off', () => {
        /** Nothing is open, so the dialog keeps its own `Escape` behaviour */
        render(<Harness disabled />);
        const input = screen.getByTestId('email');

        fireEvent.focus(input);
        fireEvent.keyDown(input, { key: 'Escape' });

        expect(openState()).toBe('false');
        expect(dialog).toHaveBeenCalled();
    });
});
