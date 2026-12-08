import { useCallback, useId, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';

import { useEventListener } from '@proton/hooks/useHandler';

import { selectUser } from '../store/selectors/user';

/** A suggestion is offered when the current input is a prefix-agnostic
 * substring of it. An exact match is filtered out: there is nothing left
 * to complete at that point. */
const matchesInput = (suggestion: string, input: string): boolean => {
    const needle = input.trim().toLowerCase();
    if (!needle) return true;
    const candidate = suggestion.toLowerCase();
    return candidate !== needle && candidate.includes(needle);
};

export type EmailSuggestions = ReturnType<typeof useEmailSuggestions>;

/** Combobox state for the login email field. The only suggestion source for
 * now is the user's account email (IDTEAM-5284). Identity items, Proton
 * addresses and SimpleLogin mailboxes are meant to be added later. */
type Options = {
    /** Set while something else owns the email field, such as an alias. The
     * gate lives here rather than in the caller's JSX so that `rootRef` and the
     * focus handlers are always wired: the capture listener binds once, on a
     * node that is always there, and focus tracking never misses a blur. */
    disabled?: boolean;
};

export const useEmailSuggestions = (
    value: string,
    onSelect: (email: string) => void,
    { disabled = false }: Options = {}
) => {
    const accountEmail = useSelector(selectUser)?.Email;

    const listboxId = useId();
    const anchorRef = useRef<HTMLDivElement>(null);

    const [focused, setFocused] = useState(false);
    const [dismissed, setDismissed] = useState(false);
    const [highlighted, setHighlighted] = useState(-1);

    /** Everything downstream keys off this: an empty list closes the dropdown
     * and makes `onKeyDown` a no-op, so `disabled` needs no other branch. */
    const suggestions = useMemo(
        () => (!disabled && accountEmail && matchesInput(accountEmail, value) ? [accountEmail] : []),
        [disabled, accountEmail, value]
    );

    const isOpen = focused && !dismissed && suggestions.length > 0;
    /** Suggestions shrink as the user types: drop a stale highlight */
    const activeIndex = highlighted < suggestions.length ? highlighted : -1;

    const close = useCallback(() => {
        setDismissed(true);
        setHighlighted(-1);
    }, []);

    const select = useCallback(
        (email: string) => {
            onSelect(email);
            close();
        },
        [onSelect, close]
    );

    const onFocus = useCallback(() => {
        setFocused(true);
        setDismissed(false);
        setHighlighted(-1);
    }, []);

    const onBlur = useCallback(() => {
        setFocused(false);
        setHighlighted(-1);
    }, []);

    const onKeyDown = useCallback(
        (evt: KeyboardEvent) => {
            if (suggestions.length === 0) return;

            /** `ArrowDown` re-opens the list after a dismissal */
            if (!isOpen) {
                if (evt.key === 'ArrowDown') {
                    evt.preventDefault();
                    setDismissed(false);
                    setHighlighted(0);
                }
                return;
            }

            switch (evt.key) {
                case 'ArrowDown':
                    evt.preventDefault();
                    setHighlighted((idx) => (idx + 1) % suggestions.length);
                    break;
                case 'ArrowUp':
                    evt.preventDefault();
                    setHighlighted((idx) => (idx <= 0 ? suggestions.length : idx) - 1);
                    break;
                case 'Enter':
                    if (activeIndex >= 0) {
                        /** Do not let the form submit on the selecting `Enter` */
                        evt.preventDefault();
                        evt.stopPropagation();
                        select(suggestions[activeIndex]);
                    }
                    break;
                case 'Escape':
                    /** Keep the surrounding panel or modal open */
                    evt.preventDefault();
                    evt.stopPropagation();
                    close();
                    break;
                case 'Tab':
                    close();
                    break;
            }
        },
        [isOpen, suggestions, activeIndex, select, close]
    );

    /** Listened for on the field container rather than through React's
     * `onKeyDown`: the field lives inside a `ModalTwo` dialog whose own
     * `Escape` hotkey calls `stopPropagation`, and React 18 dispatches from
     * the root container, which sits above that dialog. The container is below
     * it, so the event gets here first and `Escape` stays in the field. */
    useEventListener(anchorRef, 'keydown', onKeyDown, []);

    return {
        activeIndex,
        anchorRef,
        isOpen,
        listboxId,
        suggestions,
        close,
        /** Pointing at a row makes it the active one, so hover and keyboard
         * navigation never show two different highlights. `-1` clears it. */
        highlight: setHighlighted,
        onKeyDown,
        select,
        inputProps: {
            'aria-activedescendant': activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined,
            'aria-autocomplete': 'list' as const,
            'aria-controls': listboxId,
            'aria-expanded': isOpen,
            role: 'combobox',
            onBlur,
            onFocus,
        },
    };
};
