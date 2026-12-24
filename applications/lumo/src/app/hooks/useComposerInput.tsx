import type { SetStateAction } from 'react';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import { isMobile } from '@proton/shared/lib/helpers/browser';

import type { ComposerDraftKey } from '../providers/ComposerDraftProvider';
import { useComposerDrafts } from '../providers/ComposerDraftProvider';
import { isImeComposing } from '../util/keyboard';
import { shouldConvertPasteToAttachment } from '../util/pastedContentHelper';

interface ComposerInputProps {
    onSubmitCallback: (value: string) => void;
    content?: string;
    draftKey?: ComposerDraftKey;
    isGenerating?: boolean;
    isProcessingAttachment?: boolean;
    isAutocompleteActiveRef?: React.MutableRefObject<boolean>;
    onUserEdit?: () => void;
    onFocus?: () => void;
    onBlur?: () => void;
    onPasteLargeContent?: (content: string) => void;
    canSubmitWithoutText?: boolean;
}

const useComposerInput = ({
    onSubmitCallback,
    content,
    draftKey,
    isGenerating,
    isProcessingAttachment,
    isAutocompleteActiveRef,
    onUserEdit,
    onFocus,
    onBlur,
    onPasteLargeContent,
    canSubmitWithoutText = false,
}: ComposerInputProps) => {
    const drafts = useComposerDrafts();
    const [value, setInputValue] = useState(content || '');
    const latestValue = useRef(value);
    const draftEnabled = useRef(false);
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const cursorPositionRef = useRef<number>(0);

    const setValue = useCallback((update: SetStateAction<string>) => {
        const nextValue = typeof update === 'function' ? update(latestValue.current) : update;
        latestValue.current = nextValue;
        setInputValue(nextValue);
    }, []);

    const clear = useCallback(() => {
        setValue('');
        cursorPositionRef.current = 0;
    }, [setValue]);

    useLayoutEffect(() => {
        if (!drafts || draftKey === undefined) {
            if (draftEnabled.current) {
                draftEnabled.current = false;
                clear();
            }
            return;
        }
        draftEnabled.current = true;

        // A replaced editor's cleanup can save a newer value during this commit.
        const savedValue = drafts.get(draftKey) ?? '';
        drafts.delete(draftKey);
        if (savedValue !== latestValue.current) {
            setValue(savedValue);
            cursorPositionRef.current = 0;
        }
        return () => {
            if (latestValue.current) {
                drafts.set(draftKey, latestValue.current);
            }
        };
    }, [clear, draftKey, drafts, setValue]);

    const updateCursorPosition = useCallback(() => {
        if (textareaRef.current) {
            cursorPositionRef.current = textareaRef.current.selectionStart ?? 0;
        }
    }, []);

    const handleChange = useCallback(
        (e: React.ChangeEvent<HTMLTextAreaElement>) => {
            onUserEdit?.();
            setValue(e.target.value);
            cursorPositionRef.current = e.target.selectionStart ?? 0;
        },
        [onUserEdit, setValue]
    );

    const handleKeyDown = useCallback(
        (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
            if (isGenerating || isProcessingAttachment) {
                return;
            }

            const isEnter = e.key === 'Enter';
            if (!isEnter) {
                return;
            }

            // While an IME composition is in progress, Enter confirms the composition
            // candidate rather than submitting the message.
            if (isImeComposing(e)) {
                return;
            }

            // If autocomplete is active, let the autocomplete handler take over
            if (isAutocompleteActiveRef?.current) {
                return;
            }

            if (isMobile()) {
                // Mobile: allow default new-line behaviour
                return;
            }

            if (e.shiftKey) {
                // Shift+Enter: allow default new-line behaviour
                return;
            }

            // Enter: submit
            e.preventDefault();
            if (value.trim() || canSubmitWithoutText) {
                onSubmitCallback(value);
            }
        },
        [isGenerating, isProcessingAttachment, isAutocompleteActiveRef, value, onSubmitCallback, canSubmitWithoutText]
    );

    const handlePaste = useCallback(
        (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
            if (!onPasteLargeContent) {
                return;
            }
            const pastedText = e.clipboardData?.getData('text/plain');
            if (pastedText && shouldConvertPasteToAttachment(pastedText)) {
                e.preventDefault();
                onUserEdit?.();
                onPasteLargeContent(pastedText);
            }
        },
        [onPasteLargeContent, onUserEdit]
    );

    const handleSubmit = useCallback(() => {
        if (isGenerating || isProcessingAttachment) {
            return;
        }
        if (value.trim() || canSubmitWithoutText) {
            onSubmitCallback(value);
        }
    }, [isGenerating, isProcessingAttachment, value, onSubmitCallback, canSubmitWithoutText]);

    const focus = useCallback((position?: 'end') => {
        const ta = textareaRef.current;
        if (!ta) {
            return;
        }
        ta.focus();
        if (position === 'end') {
            ta.setSelectionRange(ta.value.length, ta.value.length);
        }
    }, []);

    const isEmpty = value.trim().length === 0;

    return {
        value,
        setValue,
        textareaRef,
        cursorPositionRef,
        isEmpty,
        handleSubmit,
        handleChange,
        handleKeyDown,
        handlePaste,
        updateCursorPosition,
        onFocus,
        onBlur,
        clear,
        focus,
    };
};

export default useComposerInput;
