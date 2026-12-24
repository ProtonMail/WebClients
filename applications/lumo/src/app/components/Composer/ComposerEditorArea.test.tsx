import { useState } from 'react';

import { act, fireEvent, render, screen } from '@testing-library/react';

import useComposerInput from '../../hooks/useComposerInput';
import { useGenerationInProgress } from '../../hooks/useGenerationInProgress';
import type { HandleSendMessage } from '../../hooks/useLumoActions';
import { generationRegistry } from '../../services/generation/generationRegistry';
import { ComposerMode } from '../../types';
import SiblingSelector from '../SiblingSelector';
import { ComposerAttachmentArea } from './ComposerAttachmentArea';
import { ComposerEditorArea } from './ComposerEditorArea';
import { ComposerToolbar } from './ComposerToolbar';
import { getSendScope, QueuedSendScopeContext, useQueuedComposerSend } from './hooks/useQueuedComposerSend';

vi.mock('./hooks/useFileMentionAutocomplete', () => ({
    useFileMentionAutocomplete: () => ({ mentionState: { isActive: false }, files: [] }),
}));
vi.mock('./hooks/useSkillCommandAutocomplete', () => ({
    useSkillCommandAutocomplete: () => ({
        skillCommandState: { isActive: false },
        skillCommands: [],
        skillHandles: [],
    }),
}));
vi.mock('./FileMentionComponent', () => ({ FileMentionComponent: () => null }));
vi.mock('./SkillCommandMenu', () => ({ SkillCommandMenu: () => null }));

vi.mock('../../hooks/useLumoFlags', () => ({ useLumoFlags: () => ({}) }));
vi.mock('../../hooks/useArtifactCreateSpotlight', () => ({ useArtifactCreateSpotlight: () => ({}) }));
vi.mock('../Context', () => ({ ContextProgressIndicator: () => null, ContextSizeWarning: () => null }));
vi.mock('./UploadMenuDropdown', () => ({
    UploadMenuDropdown: ({ isOpen }: { isOpen: boolean }) => (isOpen ? 'Upload menu' : null),
}));
vi.mock('./ToolMenuDropdown', () => ({ ToolMenuDropdown: () => null }));
vi.mock('./ModelModeDropdown', () => ({ ModelModeDropdown: () => null }));
vi.mock('./AspectRatioDropdown', () => ({ default: () => null }));
vi.mock('../../util/telemetry', () => ({ sendFileUploadEvent: vi.fn() }));

const Composer = ({
    loading,
    send,
    scope = 'chat',
    canSend = () => true,
    onRemove,
    conversationId,
    draftScope,
    acceptDraft = conversationId !== undefined,
}: {
    loading: boolean;
    send: (...request: Parameters<HandleSendMessage>) => void;
    scope?: string;
    canSend?: (value: string) => boolean;
    onRemove?: () => void;
    conversationId?: string;
    draftScope?: string;
    acceptDraft?: boolean;
}) => {
    const isGenerating = useGenerationInProgress(conversationId);
    const { isWaitingToSend, submit, onCancelQueuedSend } = useQueuedComposerSend(
        scope,
        loading,
        canSend,
        send,
        acceptDraft
            ? {
                  conversationId,
                  draftScope,
                  onAccepted: (value) => {
                      if (input.textareaRef.current?.value === value) input.clear();
                  },
              }
            : undefined
    );
    const input = useComposerInput({ onSubmitCallback: (value) => submit(value, false) });
    return (
        <>
            {onRemove && (
                <>
                    <ComposerAttachmentArea
                        provisionalAttachments={[
                            { id: 'upload', filename: 'test.txt', uploadedAt: '2026-01-01T00:00:00Z' },
                        ]}
                        allRelevantAttachments={[]}
                        messageChain={[]}
                        removalDisabled={isWaitingToSend}
                        onDeleteAttachment={onRemove}
                        onViewFile={vi.fn()}
                    />
                    <ComposerToolbar
                        composerMode={ComposerMode.CONVERSATION}
                        uploadsDisabled={isWaitingToSend}
                        onFilesSelected={vi.fn()}
                        onBrowseDrive={vi.fn()}
                        onDrawSketch={vi.fn()}
                        fileUploadMode="local"
                        selectedAspectRatio="1:1"
                        onAspectRatioChange={vi.fn()}
                        isCreateImageMode={false}
                        onCreateImageModeChange={vi.fn()}
                        isDictating={false}
                        onToggleDictation={vi.fn()}
                        onCancelDictation={vi.fn()}
                        onAcceptDictation={vi.fn()}
                        getDictationAudioLevel={() => 0}
                    />
                </>
            )}
            <ComposerEditorArea
                composerInput={input}
                canShowSendButton
                sendIsDisabled={!isGenerating && isWaitingToSend}
                isGenerating={isGenerating}
                isWaitingToSend={isWaitingToSend}
                onCancelQueuedSend={onCancelQueuedSend}
                isProcessingAttachment={loading}
                onAbort={() => {}}
                onSubmit={input.handleSubmit}
            />
        </>
    );
};

it.each([false, true])(
    'queues Send during recovery and keeps the draft until acceptance (resumed: %s)',
    async (resumes) => {
        const conversationId = 'recovering-chat';
        const send = vi.fn<HandleSendMessage>();
        const controller = await generationRegistry.startExclusive(conversationId, { active: false });
        try {
            const { rerender } = render(
                <Composer
                    loading={false}
                    send={send}
                    conversationId={conversationId}
                    scope="old-tip"
                    draftScope="chat-draft"
                />
            );
            const draft = screen.getByRole('textbox');
            fireEvent.change(draft, { target: { value: 'Keep this draft' } });
            fireEvent.click(screen.getByRole('button', { name: 'Start generating' }));

            expect(screen.getByRole('button', { name: 'Waiting to send' })).toBeDisabled();
            expect(screen.queryByRole('button', { name: 'Stop generating' })).not.toBeInTheDocument();
            expect(send).not.toHaveBeenCalled();
            expect(draft).toHaveValue('Keep this draft');

            rerender(
                <Composer
                    loading={false}
                    send={send}
                    conversationId={conversationId}
                    scope="recovered-tip"
                    draftScope="chat-draft"
                />
            );
            expect(screen.getByRole('button', { name: 'Waiting to send' })).toBeDisabled();

            if (resumes) {
                act(() => {
                    generationRegistry.activate(conversationId, controller);
                });
                expect(screen.getByRole('button', { name: 'Stop generating' })).toBeEnabled();
                expect(send).not.toHaveBeenCalled();
            }

            act(() => generationRegistry.finish(conversationId, controller));
            expect(send).toHaveBeenCalledExactlyOnceWith(
                'Keep this draft',
                false,
                undefined,
                undefined,
                undefined,
                expect.any(Function),
                expect.any(AbortSignal)
            );
            expect(draft).toHaveValue('Keep this draft');
            rerender(
                <Composer
                    loading={false}
                    send={send}
                    conversationId={conversationId}
                    scope="submitted-tip"
                    draftScope="chat-draft"
                />
            );
            act(() => send.mock.calls[0][5]?.());
            expect(draft).toHaveValue('');
        } finally {
            generationRegistry.finish(conversationId, controller);
        }
    }
);

it.each(['checkpoint scan', 'status reconciliation'])(
    'reacquires the Web Lock for queued Send only after %s releases it',
    async (recoveryKind) => {
        const conversationId = 'release-pending';
        const firstCallbackFinished = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        const originalLocks = Object.getOwnPropertyDescriptor(navigator, 'locks');
        let isHeld = false;
        const request = vi.fn(async (name: string, _options: LockOptions, granted: LockGrantedCallback<unknown>) => {
            if (isHeld) return granted(null);
            isHeld = true;
            try {
                return await granted({ name, mode: 'exclusive' });
            } finally {
                firstCallbackFinished.resolve();
                await release.promise;
                isHeld = false;
            }
        });
        Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } });
        const send = vi.fn<HandleSendMessage>(async (_value, _webSearch, _image, _query, _artifact, accept) => {
            const controller = await generationRegistry.startExclusive(conversationId);
            try {
                accept?.();
            } finally {
                generationRegistry.finish(conversationId, controller);
            }
        });

        const inspectionStarted = Promise.withResolvers<void>();
        const inspection = Promise.withResolvers<void>();
        const inspect = () => {
            inspectionStarted.resolve();
            return inspection.promise;
        };
        const scan = async () => {
            const recovery = await generationRegistry.startExclusive(conversationId, { active: false });
            try {
                await inspect();
            } finally {
                generationRegistry.finish(conversationId, recovery);
            }
        };
        const recovery =
            recoveryKind === 'checkpoint scan' ? scan() : generationRegistry.withIdleLock(conversationId, inspect);

        try {
            await inspectionStarted.promise;
            render(<Composer loading={false} send={send} conversationId={conversationId} />);
            const draft = screen.getByRole('textbox');
            fireEvent.change(draft, { target: { value: 'Send after recovery' } });
            fireEvent.click(screen.getByRole('button', { name: 'Start generating' }));

            await act(async () => {
                inspection.resolve();
                await firstCallbackFinished.promise;
            });
            expect(screen.getByRole('button', { name: 'Waiting to send' })).toBeDisabled();
            expect(request).toHaveBeenCalledOnce();
            expect(send).not.toHaveBeenCalled();
            expect(draft).toHaveValue('Send after recovery');

            await act(async () => release.resolve());
            expect(request).toHaveBeenCalledTimes(2);
            expect(send).toHaveBeenCalledOnce();
            expect(draft).toHaveValue('');
        } finally {
            await act(async () => {
                inspection.resolve();
                release.resolve();
                await recovery;
            });
            if (originalLocks) {
                Object.defineProperty(navigator, 'locks', originalLocks);
            } else {
                Reflect.deleteProperty(navigator, 'locks');
            }
        }
    }
);

it.each([false, true])('handles a queued Send behind a second tab (cancelled: %s)', async (cancel) => {
    const conversationId = 'competing-tabs';
    const originalLocks = Object.getOwnPropertyDescriptor(navigator, 'locks');
    let heldUntil: Promise<void> | undefined;
    const request = vi.fn(async (name: string, options: LockOptions, granted: LockGrantedCallback<unknown>) => {
        while (heldUntil) {
            if (options.ifAvailable) return granted(null);
            await heldUntil;
        }
        options.signal?.throwIfAborted();
        const release = Promise.withResolvers<void>();
        heldUntil = release.promise;
        try {
            return await granted({ name, mode: 'exclusive' });
        } finally {
            heldUntil = undefined;
            release.resolve();
        }
    });
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } });
    const otherTabAcquired = Promise.withResolvers<void>();
    const releaseOtherTab = Promise.withResolvers<void>();
    const sendAcquired = Promise.withResolvers<void>();
    const addMessage = Promise.withResolvers<void>();
    const send = vi.fn<HandleSendMessage>(
        async (_value, _webSearch, _image, _query, _artifact, accept, waitForLock) => {
            const controller = await generationRegistry.startExclusive(conversationId, { waitForLock });
            try {
                sendAcquired.resolve();
                await addMessage.promise;
                accept?.();
            } finally {
                generationRegistry.finish(conversationId, controller);
            }
        }
    );

    try {
        const recovery = await generationRegistry.startExclusive(conversationId, { active: false });
        const otherTab = request(request.mock.calls[0][0], {}, async () => {
            otherTabAcquired.resolve();
            await releaseOtherTab.promise;
        });
        render(<Composer loading={false} send={send} conversationId={conversationId} />);
        const draft = screen.getByRole('textbox');
        fireEvent.change(draft, { target: { value: 'Wait for both tabs' } });
        fireEvent.click(screen.getByRole('button', { name: 'Start generating' }));

        await act(async () => {
            generationRegistry.finish(conversationId, recovery);
            await otherTabAcquired.promise;
        });
        expect(send).toHaveBeenCalledOnce();
        expect(screen.getByRole('button', { name: 'Waiting to send' })).toBeDisabled();
        expect(screen.queryByRole('button', { name: 'Stop generating' })).not.toBeInTheDocument();
        expect(draft).toHaveValue('Wait for both tabs');

        if (cancel) {
            fireEvent.click(screen.getByRole('button', { name: 'Cancel send' }));
            expect(send.mock.calls[0][6]?.aborted).toBe(true);
            expect(draft).toBeEnabled();
            expect(draft).toHaveFocus();
            expect(draft).toHaveValue('Wait for both tabs');
            expect(screen.queryByRole('button', { name: 'Waiting to send' })).not.toBeInTheDocument();

            await act(async () => {
                releaseOtherTab.resolve();
                await otherTab;
                await expect(send.mock.results[0].value).rejects.toMatchObject({ name: 'AbortError' });
            });
            expect(draft).toHaveValue('Wait for both tabs');
            expect(screen.queryByRole('button', { name: 'Stop generating' })).not.toBeInTheDocument();
            expect(send).toHaveBeenCalledOnce();
            return;
        }

        await act(async () => {
            releaseOtherTab.resolve();
            await otherTab;
            await sendAcquired.promise;
        });
        expect(draft).toHaveValue('Wait for both tabs');
        await act(async () => addMessage.resolve());
        expect(draft).toHaveValue('');
        expect(send).toHaveBeenCalledOnce();
    } finally {
        await act(async () => {
            generationRegistry.finish(conversationId);
            releaseOtherTab.resolve();
            addMessage.resolve();
        });
        if (originalLocks) {
            Object.defineProperty(navigator, 'locks', originalLocks);
        } else {
            Reflect.deleteProperty(navigator, 'locks');
        }
    }
});

it('prevents a second Send on a fresh draft while acceptance is pending', async () => {
    const acceptance = Promise.withResolvers<void>();
    const send = vi.fn<HandleSendMessage>(() => acceptance.promise);
    render(<Composer loading={false} send={send} acceptDraft />);
    const draft = screen.getByRole('textbox');
    fireEvent.change(draft, { target: { value: 'First message' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start generating' }));
    const waiting = screen.getByRole('button', { name: 'Waiting to send' });
    expect(waiting).toBeDisabled();
    fireEvent.click(waiting);
    expect(send).toHaveBeenCalledOnce();
    expect(draft).toHaveValue('First message');

    await act(async () => {
        acceptance.resolve();
    });
    expect(draft).toHaveValue('First message');
    expect(screen.getByRole('button', { name: 'Start generating' })).toBeEnabled();
});

it('keeps a new composer draft when a previous send is accepted after navigation', async () => {
    const acceptance = Promise.withResolvers<void>();
    const send = vi.fn<HandleSendMessage>(() => acceptance.promise);
    const { rerender } = render(<Composer loading={false} send={send} scope="first" acceptDraft />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Same text' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start generating' }));

    rerender(<Composer loading={false} send={send} scope="second" acceptDraft />);
    expect(screen.getByRole('button', { name: 'Start generating' })).toBeEnabled();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Same text' } });
    await act(async () => {
        send.mock.calls[0][5]?.();
        acceptance.resolve();
    });
    expect(screen.getByRole('textbox')).toHaveValue('Same text');
});

it('locks the draft, explains the wait on hover, and sends once attachment processing ends', async () => {
    const submit = vi.fn();
    const { rerender } = render(<Composer loading send={submit} />);
    const draft = screen.getByRole('textbox');
    fireEvent.change(draft, { target: { value: 'What does the file say?' } });
    const send = screen.getByRole('button', { name: 'Start generating' });
    expect(send).toBeEnabled();
    fireEvent.click(send);
    expect(submit).not.toHaveBeenCalled();

    expect(screen.getByRole('button', { name: 'Please wait for files to finish processing' })).toBe(send);
    expect(send).toBeDisabled();
    expect(send).toHaveClass('composer-submit-button__action');
    expect(screen.getByTestId('circle-loader').closest('.button-loader-container')).toBeInTheDocument();
    expect(draft).toBeDisabled();
    expect(draft).toHaveValue('What does the file say?');
    fireEvent.mouseEnter(send.parentElement!);
    expect(
        await screen.findByText('Please wait for files to finish processing', undefined, { timeout: 2500 })
    ).toBeInTheDocument();

    rerender(<Composer loading={false} send={submit} />);
    expect(screen.getByRole('button', { name: 'Start generating' })).toBe(send);
    expect(send).toBeEnabled();
    expect(screen.queryByTestId('circle-loader')).toBeNull();
    expect(submit).toHaveBeenCalledExactlyOnceWith('What does the file say?', false);
    expect(draft).toBeEnabled();
});

it('does not send a queued message into a different conversation', () => {
    const submit = vi.fn();
    const { rerender } = render(<Composer loading send={submit} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'For the original chat' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start generating' }));
    rerender(<Composer loading={false} send={submit} scope="another-chat" />);
    rerender(<Composer loading={false} send={submit} />);
    expect(submit).not.toHaveBeenCalled();
});

it('locks both sibling arrows and attachment controls only while queued', () => {
    const send = vi.fn();
    const remove = vi.fn();
    const next = vi.fn();
    const prev = vi.fn();
    const Chat = ({ loading }: { loading: boolean }) => (
        <QueuedSendScopeContext.Provider value={useState<string>()}>
            <SiblingSelector siblingInfo={{ idx: 1, count: 3, onNext: next, onPrev: prev }} />
            <Composer loading={loading} send={send} onRemove={remove} />
        </QueuedSendScopeContext.Provider>
    );
    const { container, rerender } = render(<Chat loading />);
    const arrows = screen.getByText('2 / 3').parentElement!.querySelectorAll('button');
    expect(arrows).toHaveLength(2);
    const fileInput = container.querySelector('input[type=file]')!;
    const upload = fileInput.nextElementSibling!;
    const controls = [...arrows, upload, screen.getByTestId('remove-button')];
    for (const control of controls) expect(control).toBeEnabled();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Queued' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start generating' }));
    expect(fileInput).toBeDisabled();
    for (const control of controls) {
        expect(control).toBeDisabled();
        fireEvent.click(control);
    }
    expect(screen.queryByText('Upload menu')).toBeNull();
    expect(remove).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
    expect(prev).not.toHaveBeenCalled();
    rerender(<Chat loading={false} />);
    expect(send).toHaveBeenCalledExactlyOnceWith('Queued', false);
    for (const control of controls) expect(control).toBeEnabled();
    expect(fileInput).toBeEnabled();
    fireEvent.click(upload);
    expect(screen.getByText('Upload menu')).toBeInTheDocument();
});

it.each([
    ['branch', 'other-tip', 'file'],
    ['attachment', 'tip', 'other-file'],
])('keeps the draft if the %s changes outside the composer', (_, tip, file) => {
    const send = vi.fn();
    const scope = (tipId: string, id: string) => getSendScope('chat', 'draft', true, tipId, [{ id }]);
    const { rerender } = render(<Composer loading send={send} scope={scope('tip', 'file')} />);
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'Original draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start generating' }));
    rerender(<Composer loading={false} send={send} scope={scope(tip, file)} />);
    expect(input).toBeEnabled();
    expect(input).toHaveValue('Original draft');
    expect(send).not.toHaveBeenCalled();
});

it('validates immediate sends once and rechecks a queued send before releasing it', () => {
    const send = vi.fn();
    const canSend = vi.fn(() => true);
    const { rerender } = render(<Composer loading={false} send={send} canSend={canSend} />);
    const draft = screen.getByRole('textbox');
    const button = screen.getByRole('button', { name: 'Start generating' });
    fireEvent.change(draft, { target: { value: 'Immediate' } });
    fireEvent.click(button);
    expect(canSend).toHaveBeenCalledExactlyOnceWith('Immediate');
    expect(send).toHaveBeenCalledExactlyOnceWith('Immediate', false);

    rerender(<Composer loading send={send} canSend={canSend} />);
    fireEvent.change(draft, { target: { value: 'Waiting' } });
    fireEvent.click(button);
    expect(canSend).toHaveBeenNthCalledWith(2, 'Waiting');
    expect(draft).toBeDisabled();
    const blocked = vi.fn(() => false);
    rerender(<Composer loading={false} send={send} canSend={blocked} />);
    expect(blocked).toHaveBeenCalledExactlyOnceWith('Waiting', false);
    expect(send).toHaveBeenCalledOnce();
    expect(draft).toBeEnabled();
    expect(draft).toHaveValue('Waiting');
});
