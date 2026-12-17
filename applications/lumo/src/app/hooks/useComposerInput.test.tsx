import type { PropsWithChildren } from 'react';
import { Fragment, StrictMode } from 'react';

import { act, renderHook } from '@testing-library/react';

import type { ComposerDraftKey } from '../providers/ComposerDraftProvider';
import { ComposerDraftProvider, useComposerDrafts } from '../providers/ComposerDraftProvider';
import useComposerInput from './useComposerInput';

const setup = (initialDraftKey: ComposerDraftKey) => {
    let sessionKey = 'first-session';
    let editorKey = 0;
    const onSubmitCallback = vi.fn();
    const initialProps: { draftKey?: ComposerDraftKey } = { draftKey: initialDraftKey };
    const { result, rerender } = renderHook(
        ({ draftKey }) => ({
            input: useComposerInput({ draftKey, onSubmitCallback }),
            drafts: useComposerDrafts(),
        }),
        {
            initialProps,
            wrapper: ({ children }: PropsWithChildren) => (
                <StrictMode>
                    <ComposerDraftProvider sessionKey={sessionKey}>
                        <Fragment key={editorKey}>{children}</Fragment>
                    </ComposerDraftProvider>
                </StrictMode>
            ),
        }
    );

    return {
        result,
        open: (draftKey?: ComposerDraftKey) => rerender({ draftKey }),
        replaceEditor: (draftKey: ComposerDraftKey) => {
            editorKey++;
            rerender({ draftKey });
        },
        switchSession: (nextSession: string, draftKey: ComposerDraftKey) => {
            sessionKey = nextSession;
            rerender({ draftKey });
        },
    };
};

describe('composer drafts', () => {
    it.each([
        ['two conversations', 'conversation:first', 'conversation:second'],
        ['New Chat and a conversation', 'new-chat', 'conversation:first'],
        ['two projects', 'project:first', 'project:second'],
        ['New Chat and a project', 'new-chat', 'project:first'],
    ] as const)('keeps separate drafts for %s', (_label, firstKey, secondKey) => {
        const { result, open } = setup(firstKey);
        const firstDraft = '  First draft\nSecond line  ';
        act(() => result.current.input.setValue(firstDraft));

        open(secondKey);
        expect(result.current.input.value).toBe('');
        act(() => result.current.input.setValue('Other draft'));

        open(firstKey);
        expect(result.current.input.value).toBe(firstDraft);
        open(secondKey);
        expect(result.current.input.value).toBe('Other draft');
    });

    it('saves the latest edit on departure even if it has not rendered yet', () => {
        const { result, open } = setup('conversation:first');
        act(() => result.current.input.setValue('First edit'));
        expect(result.current.drafts?.has('conversation:first')).toBe(false);

        act(() => {
            result.current.input.setValue((value) => `${value} and last edit`);
            open('conversation:second');
        });
        expect(result.current.input.value).toBe('');
        act(() => result.current.input.setValue('Other conversation'));

        open('conversation:first');
        expect(result.current.input.value).toBe('First edit and last edit');
    });

    it('restores the latest text when an editor is replaced for the same draft', () => {
        const { result, replaceEditor } = setup('new-chat');
        const { textareaRef } = result.current.input;

        act(() => {
            result.current.input.setValue('Draft for the replacement editor');
            replaceEditor('new-chat');
        });

        expect(result.current.input.textareaRef).not.toBe(textareaRef);
        expect(result.current.input.value).toBe('Draft for the replacement editor');
    });

    it('keeps a draft cleared when the editor leaves in the same update', () => {
        const { result, open } = setup('project:first');
        act(() => result.current.input.setValue('Draft to send'));
        open('conversation:first');
        expect(result.current.input.value).toBe('');
        open('project:first');
        expect(result.current.input.value).toBe('Draft to send');

        act(() => {
            result.current.input.clear();
            open('conversation:created');
        });

        expect(result.current.input.value).toBe('');
        open('project:first');
        expect(result.current.input.value).toBe('');
    });

    it('keeps the regular New Chat draft separate from an editor without draft storage', () => {
        const { result, open } = setup('new-chat');
        act(() => result.current.input.setValue('Regular New Chat draft'));

        open();
        expect(result.current.input.value).toBe('');
        act(() => result.current.input.setValue('Ghost text'));

        open('new-chat');
        expect(result.current.input.value).toBe('Regular New Chat draft');
    });

    it('clears active and saved drafts on a session change without remounting the editor', () => {
        const { result, open, switchSession } = setup('conversation:first');
        act(() => result.current.input.setValue('Saved conversation draft'));
        open('new-chat');
        act(() => result.current.input.setValue('Active New Chat draft'));
        const { textareaRef } = result.current.input;

        switchSession('second-session', 'new-chat');
        expect(result.current.input.textareaRef).toBe(textareaRef);
        expect(result.current.input.value).toBe('');
        open('conversation:first');
        expect(result.current.input.value).toBe('');
    });
});
