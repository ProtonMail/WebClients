import { useSelector } from 'react-redux';

import { act, renderHook } from '@testing-library/react';

import { useEmailSuggestions } from './useEmailSuggestions';

vi.mock('react-redux', () => ({ useSelector: vi.fn() }));

const ACCOUNT_EMAIL = 'eric.norbert@proton.me';
const mockUseSelector = vi.mocked(useSelector);

/** Only the user account email is selected by the hook */
const setAccountEmail = (Email?: string) => mockUseSelector.mockReturnValue(Email ? { Email } : undefined);

const render = (value: string = '', disabled: boolean = false) => {
    const onSelect = vi.fn();
    const hook = renderHook(({ value, disabled }) => useEmailSuggestions(value, onSelect, { disabled }), {
        initialProps: { value, disabled },
    });
    return { hook, onSelect };
};

describe('useEmailSuggestions', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        setAccountEmail(ACCOUNT_EMAIL);
    });

    test('suggests the account email on an empty field', () => {
        const { hook } = render();
        act(() => hook.result.current.inputProps.onFocus());
        expect(hook.result.current.suggestions).toEqual([ACCOUNT_EMAIL]);
        expect(hook.result.current.isOpen).toBe(true);
    });

    test('stays closed while the field is not focused', () => {
        const { hook } = render();
        expect(hook.result.current.isOpen).toBe(false);
    });

    test('suggests nothing when there is no account email', () => {
        setAccountEmail(undefined);
        const { hook } = render();
        act(() => hook.result.current.inputProps.onFocus());
        expect(hook.result.current.suggestions).toEqual([]);
        expect(hook.result.current.isOpen).toBe(false);
    });

    test('keeps matching suggestions while typing, case-insensitively', () => {
        const { hook } = render();
        act(() => hook.result.current.inputProps.onFocus());
        hook.rerender({ value: 'ERIC.N', disabled: false });
        expect(hook.result.current.suggestions).toEqual([ACCOUNT_EMAIL]);
    });

    test('drops the suggestion on a non-matching value', () => {
        const { hook } = render();
        act(() => hook.result.current.inputProps.onFocus());
        hook.rerender({ value: 'someone-else', disabled: false });
        expect(hook.result.current.suggestions).toEqual([]);
        expect(hook.result.current.isOpen).toBe(false);
    });

    test('drops the suggestion once the value matches it exactly', () => {
        const { hook } = render();
        act(() => hook.result.current.inputProps.onFocus());
        hook.rerender({ value: ACCOUNT_EMAIL.toUpperCase(), disabled: false });
        expect(hook.result.current.suggestions).toEqual([]);
    });

    test('selects the highlighted suggestion on `Enter`', () => {
        const { hook, onSelect } = render();
        act(() => hook.result.current.inputProps.onFocus());

        const arrowDown = { key: 'ArrowDown', preventDefault: vi.fn() } as any;
        act(() => hook.result.current.onKeyDown(arrowDown));
        expect(hook.result.current.activeIndex).toBe(0);

        const enter = { key: 'Enter', preventDefault: vi.fn(), stopPropagation: vi.fn() } as any;
        act(() => hook.result.current.onKeyDown(enter));

        expect(enter.preventDefault).toHaveBeenCalled();
        expect(onSelect).toHaveBeenCalledWith(ACCOUNT_EMAIL);
        expect(hook.result.current.isOpen).toBe(false);
    });

    test('does not swallow `Enter` when nothing is highlighted', () => {
        const { hook, onSelect } = render();
        act(() => hook.result.current.inputProps.onFocus());

        const enter = { key: 'Enter', preventDefault: vi.fn(), stopPropagation: vi.fn() } as any;
        act(() => hook.result.current.onKeyDown(enter));

        expect(enter.preventDefault).not.toHaveBeenCalled();
        expect(onSelect).not.toHaveBeenCalled();
    });

    test('`Escape` closes without bubbling to the surrounding panel', () => {
        const { hook } = render();
        act(() => hook.result.current.inputProps.onFocus());

        const escape = { key: 'Escape', preventDefault: vi.fn(), stopPropagation: vi.fn() } as any;
        act(() => hook.result.current.onKeyDown(escape));

        expect(escape.stopPropagation).toHaveBeenCalled();
        expect(hook.result.current.isOpen).toBe(false);
    });

    test('re-opens on a new focus after a dismissal', () => {
        const { hook } = render();
        act(() => hook.result.current.inputProps.onFocus());
        act(() => hook.result.current.close());
        expect(hook.result.current.isOpen).toBe(false);

        act(() => hook.result.current.inputProps.onBlur());
        act(() => hook.result.current.inputProps.onFocus());
        expect(hook.result.current.isOpen).toBe(true);
    });

    test('`ArrowDown` re-opens the list after a dismissal and highlights the first row', () => {
        const { hook } = render();
        act(() => hook.result.current.inputProps.onFocus());
        act(() => hook.result.current.close());
        expect(hook.result.current.isOpen).toBe(false);

        const arrowDown = { key: 'ArrowDown', preventDefault: vi.fn() } as any;
        act(() => hook.result.current.onKeyDown(arrowDown));

        expect(arrowDown.preventDefault).toHaveBeenCalled();
        expect(hook.result.current.isOpen).toBe(true);
        expect(hook.result.current.activeIndex).toBe(0);
    });

    test('hovering a row makes it the active one', () => {
        const { hook, onSelect } = render();
        act(() => hook.result.current.inputProps.onFocus());
        act(() => hook.result.current.highlight(0));
        expect(hook.result.current.activeIndex).toBe(0);

        /** `Enter` then commits the row under the cursor */
        const enter = { key: 'Enter', preventDefault: vi.fn(), stopPropagation: vi.fn() } as any;
        act(() => hook.result.current.onKeyDown(enter));
        expect(onSelect).toHaveBeenCalledWith(ACCOUNT_EMAIL);

        act(() => hook.result.current.highlight(-1));
        expect(hook.result.current.activeIndex).toBe(-1);
    });

    test('ignores keys when there is nothing to suggest', () => {
        setAccountEmail(undefined);
        const { hook } = render();
        act(() => hook.result.current.inputProps.onFocus());

        const arrowDown = { key: 'ArrowDown', preventDefault: vi.fn() } as any;
        act(() => hook.result.current.onKeyDown(arrowDown));

        expect(arrowDown.preventDefault).not.toHaveBeenCalled();
        expect(hook.result.current.isOpen).toBe(false);
    });

    describe('when something else owns the field', () => {
        test('suggests nothing while disabled', () => {
            const { hook } = render('', true);
            act(() => hook.result.current.inputProps.onFocus());
            expect(hook.result.current.suggestions).toEqual([]);
            expect(hook.result.current.isOpen).toBe(false);
        });

        test('works normally once the gate is lifted mid-form', () => {
            /** Editing a login whose email is an alias, then replacing it with
             * a plain address: the field stays mounted throughout. */
            const { hook, onSelect } = render('', true);
            hook.rerender({ value: '', disabled: false });

            act(() => hook.result.current.inputProps.onFocus());
            expect(hook.result.current.isOpen).toBe(true);

            const arrowDown = { key: 'ArrowDown', preventDefault: vi.fn() } as any;
            act(() => hook.result.current.onKeyDown(arrowDown));
            expect(arrowDown.preventDefault).toHaveBeenCalled();
            expect(hook.result.current.activeIndex).toBe(0);

            const enter = { key: 'Enter', preventDefault: vi.fn(), stopPropagation: vi.fn() } as any;
            act(() => hook.result.current.onKeyDown(enter));
            expect(onSelect).toHaveBeenCalledWith(ACCOUNT_EMAIL);
        });

        test('`Escape` still does not reach the surrounding panel after the gate is lifted', () => {
            const { hook } = render('', true);
            hook.rerender({ value: '', disabled: false });
            act(() => hook.result.current.inputProps.onFocus());

            const escape = { key: 'Escape', preventDefault: vi.fn(), stopPropagation: vi.fn() } as any;
            act(() => hook.result.current.onKeyDown(escape));

            expect(escape.stopPropagation).toHaveBeenCalled();
            expect(hook.result.current.isOpen).toBe(false);
        });

        test('keeps tracking focus while disabled, so it does not re-open on an unfocused field', () => {
            /** Typing an alias disables it; blurring must still be seen, or
             * lifting the gate later would pop the dropdown open unfocused. */
            const { hook } = render();
            act(() => hook.result.current.inputProps.onFocus());
            expect(hook.result.current.isOpen).toBe(true);

            hook.rerender({ value: '', disabled: true });
            act(() => hook.result.current.inputProps.onBlur());

            hook.rerender({ value: '', disabled: false });
            expect(hook.result.current.isOpen).toBe(false);
        });
    });

    test('selecting a suggestion reports it and closes', () => {
        const { hook, onSelect } = render();
        act(() => hook.result.current.inputProps.onFocus());
        act(() => hook.result.current.select(ACCOUNT_EMAIL));

        expect(onSelect).toHaveBeenCalledWith(ACCOUNT_EMAIL);
        expect(hook.result.current.isOpen).toBe(false);
    });
});
