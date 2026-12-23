import { act, renderHook } from '@testing-library/react';

import { clearPendingNativeEdit, getPendingNativeEdit, setPendingNativeEdit } from '../../../remote/nativeEditStore';
import { Role } from '../../../types';
import { useNativeComposerPromptApi } from './useNativeComposerPromptApi';

afterEach(() => clearPendingNativeEdit());

it('keeps a blocked native edit pending until the restored chat accepts it', async () => {
    const onComplete = vi.fn();
    let ready = false;
    setPendingNativeEdit({
        message: { id: 'm', conversationId: 'chat', createdAt: '2026-01-01', role: Role.User },
        handleEditMessage: async (_message, _text, _webSearch, accept) => {
            if (ready) accept?.();
        },
        onComplete,
    });
    renderHook(() => useNativeComposerPromptApi(vi.fn(), vi.fn()));
    const submit = () =>
        act(async () => {
            window.dispatchEvent(
                new CustomEvent('lumo:sendPrompt', { detail: { text: 'Edited question', webSearchEnabled: false } })
            );
        });
    await submit();
    expect(getPendingNativeEdit()?.message.id).toBe('m');
    expect(onComplete).not.toHaveBeenCalled();
    ready = true;
    await submit();
    expect(getPendingNativeEdit()).toBeNull();
    expect(onComplete).toHaveBeenCalledOnce();
});
