import { useState } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';

import useComposerInput from '../../hooks/useComposerInput';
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
}: {
    loading: boolean;
    send: (text: string) => void;
    scope?: string;
    canSend?: (value: string) => boolean;
    onRemove?: () => void;
}) => {
    const { isWaitingToSend, submit } = useQueuedComposerSend(scope, loading, canSend, send);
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
                sendIsDisabled={isWaitingToSend}
                isGenerating={false}
                isWaitingToSend={isWaitingToSend}
                onSubmit={input.handleSubmit}
            />
        </>
    );
};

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
    expect(blocked).toHaveBeenCalledExactlyOnceWith('Waiting');
    expect(send).toHaveBeenCalledOnce();
    expect(draft).toBeEnabled();
    expect(draft).toHaveValue('Waiting');
});
