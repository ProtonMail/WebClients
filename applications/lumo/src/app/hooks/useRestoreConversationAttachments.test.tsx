import { act, renderHook } from '@testing-library/react';

import { useQueuedComposerSend } from '../components/Composer/hooks/useQueuedComposerSend';
import type { AttachmentLoadingStateMap } from '../redux/slices/attachmentLoadingState';
import { pullAttachmentRequest } from '../redux/slices/core/attachments';
import type { Attachment, Message } from '../types';
import { Role } from '../types';
import { useRestoreConversationAttachments } from './useRestoreConversationAttachments';

const dispatch = vi.fn();
const notify = vi.fn();
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: notify }),
}));
const file = { id: 'upload', filename: 'sample.txt', uploadedAt: '2026-01-01T00:00:00Z' };
const message: Message = {
    id: 'first',
    conversationId: 'chat',
    createdAt: file.uploadedAt,
    role: Role.User,
    attachments: [file],
};
const initialState = () => ({
    attachments: {} as Record<string, Attachment>,
    idmap: { local2remote: { attachment: {} as Record<string, string> } },
    attachmentLoadingState: {} as AttachmentLoadingStateMap,
});
let state = initialState();
vi.mock('../redux/hooks', () => ({
    useLumoDispatch: () => dispatch,
    useLumoSelector: (select: (value: typeof state) => unknown) => select(state),
}));

beforeEach(() => {
    state = initialState();
    dispatch.mockClear();
    notify.mockClear();
});

it('restores a repeated upload once when sync supplies its remote ID', () => {
    const { rerender, result } = renderHook(() =>
        useRestoreConversationAttachments([message, { ...message, id: 'second' }], 'space')
    );
    expect(result.current.blocked).toBe(true);
    expect(dispatch).not.toHaveBeenCalled();
    state.idmap.local2remote.attachment.upload = 'remote';
    rerender();
    expect(dispatch).toHaveBeenCalledWith(pullAttachmentRequest({ id: file.id, spaceId: 'space' }));
    state.attachmentLoadingState.upload = { loading: true };
    rerender();
    expect(result.current.blocked).toBe(true);
    state.attachments.upload = { ...file, markdown: 'Restored text' };
    state.attachmentLoadingState = {};
    rerender();
    expect(result.current.blocked).toBe(false);
    expect(dispatch).toHaveBeenCalledOnce();
});

it('only downloads missing manual uploads in the active conversation', () => {
    const files: Attachment[] = [
        file,
        { ...file, id: 'cached' },
        { ...file, id: 'drive', driveNodeId: 'node' },
        { ...file, id: 'search', autoRetrieved: true },
        { ...file, id: 'pending' },
        { ...file, id: 'generated', role: Role.Assistant },
    ];
    state.attachments.cached = { ...file, id: 'cached', markdown: 'Local text' };
    state.attachmentLoadingState.pending = { loading: true };
    state.idmap.local2remote.attachment = Object.fromEntries(
        [...files, { id: 'other' }].map(({ id }) => [id, 'remote-' + id])
    );
    renderHook(() =>
        useRestoreConversationAttachments(
            [
                { ...message, attachments: files },
                { ...message, id: 'answer', role: Role.Assistant, attachments: [{ ...file, id: 'other' }] },
            ],
            'space'
        )
    );
    expect(dispatch).toHaveBeenCalledOnce();
    expect(dispatch).toHaveBeenCalledWith(pullAttachmentRequest({ id: file.id, spaceId: 'space' }));
});

it('does not loop on failure and retries when the conversation reopens', () => {
    state.idmap.local2remote.attachment.upload = 'remote';
    const { result, rerender } = renderHook(
        (messages: Message[]) => useRestoreConversationAttachments(messages, 'space'),
        {
            initialProps: [message],
        }
    );
    state.attachmentLoadingState.upload = { loading: false, error: 'Offline' };
    rerender([message]);
    expect(dispatch).toHaveBeenCalledOnce();
    rerender([]);
    rerender([message]);
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenCalledOnce();
    expect(result.current.blocked).toBe(true);
    expect(result.current.shouldOmit(file.id)).toBe(false);
    state.attachmentLoadingState.upload = { loading: true };
    rerender([message]);
    expect(result.current.blocked).toBe(true);
    state.attachments.upload = { ...file, markdown: 'Recovered' };
    rerender([message]);
    expect(result.current.blocked).toBe(false);
    expect(notify).toHaveBeenCalledOnce();
});

it('warns only when the new attempt fails, even with the same error text', () => {
    state.idmap.local2remote.attachment.upload = 'remote';
    state.attachmentLoadingState.upload = { loading: false, error: 'Offline' };
    const { result, rerender } = renderHook(() => useRestoreConversationAttachments([message], 'space'));
    expect(result.current.blocked).toBe(true);
    expect(notify).not.toHaveBeenCalled();
    state.attachmentLoadingState.upload = { loading: false, error: 'Offline' };
    rerender();
    expect(result.current.blocked).toBe(false);
    expect(result.current.shouldOmit(file.id)).toBe(true);
    expect(notify).toHaveBeenCalledOnce();
    expect(dispatch).toHaveBeenCalledOnce();
});

it('omits failed uploads and warns once while other files finish restoring', () => {
    const second = { ...file, id: 'second' };
    const { result, rerender } = renderHook(() =>
        useRestoreConversationAttachments([{ ...message, attachments: [file, second] }], 'space')
    );
    state.attachmentLoadingState.upload = { loading: false, error: 'offline' };
    rerender();
    expect(result.current.blocked).toBe(true);
    expect(notify).toHaveBeenCalledWith({ type: 'warning', text: expect.stringContaining(file.filename) });
    state.attachments.second = { ...second, markdown: 'Ready' };
    rerender();
    expect(result.current.blocked).toBe(false);
    expect(notify).toHaveBeenCalledOnce();
    expect(result.current.shouldOmit(file.id)).toBe(true);
    expect(result.current.shouldOmit(second.id)).toBe(false);
});

it('sends the queued draft silently when a file is still loading after 15 seconds', () => {
    vi.useFakeTimers();
    state.attachmentLoadingState.upload = { loading: true };
    try {
        const send = vi.fn();
        const { result } = renderHook(() => {
            const restore = useRestoreConversationAttachments([message], 'space');
            const queue = useQueuedComposerSend(message.conversationId, restore.blocked, () => true, send);
            return { ...restore, ...queue };
        });
        act(() => result.current.submit('What does the file say?', false));
        act(() => vi.advanceTimersByTime(14_999));
        expect(result.current.blocked).toBe(true);
        expect(send).not.toHaveBeenCalled();
        expect(notify).not.toHaveBeenCalled();
        act(() => vi.advanceTimersByTime(1));
        expect(result.current.blocked).toBe(false);
        expect(notify).not.toHaveBeenCalled();
        expect(result.current.shouldOmit(file.id)).toBe(true);
        expect(send).toHaveBeenCalledExactlyOnceWith('What does the file say?', false);
    } finally {
        vi.useRealTimers();
    }
});

it('does not block on an upload excluded from the context', () => {
    const { result } = renderHook(() =>
        useRestoreConversationAttachments([message], 'space', [
            { messageId: message.id, excludedFiles: [file.filename] },
        ])
    );
    expect(result.current.blocked).toBe(false);
});

it('unblocks as soon as a deletion is confirmed and never retries a deleted file', () => {
    const { result, rerender } = renderHook(() => useRestoreConversationAttachments([message], 'space'));
    expect(result.current.blocked).toBe(true);
    state.attachmentLoadingState.upload = { loading: false, deleted: true };
    state.idmap.local2remote.attachment.upload = 'remote';
    rerender();
    expect(result.current.blocked).toBe(false);
    expect(dispatch).not.toHaveBeenCalled();
});

const recent: Message = { ...message, id: 'recent', attachments: [] };
const boundary: Message = {
    id: 'summary',
    role: Role.Assistant,
    createdAt: file.uploadedAt,
    conversationId: message.conversationId,
    compaction: {
        summary: 'Earlier discussion',
        summarizedMessageIds: [message.id],
        keptMessageIds: [recent.id],
        createdAt: file.uploadedAt,
        stats: {
            tokensBefore: 100,
            tokensAfter: 10,
            tokensRemoved: 90,
            summarizedMessageCount: 1,
            keptMessageCount: 1,
            clearedToolResultCount: 0,
            appliedStrategies: ['llm_summary'],
            usedLlmSummary: true,
        },
    },
};

it('restores old file cards without blocking the compacted conversation', () => {
    state.idmap.local2remote.attachment.upload = 'remote';
    const { result, rerender } = renderHook((chain: Message[]) => useRestoreConversationAttachments(chain, 'space'), {
        initialProps: [message, recent, boundary],
    });
    expect(dispatch).toHaveBeenCalledWith(pullAttachmentRequest({ id: file.id, spaceId: 'space' }));
    expect(result.current.blocked).toBe(false);
    state.attachmentLoadingState.upload = { loading: false, error: 'Offline' };
    rerender([message, recent, boundary]);
    expect(result.current.blocked).toBe(false);
    rerender([message, { ...recent, attachments: [file] }, boundary]);
    expect(result.current.blocked).toBe(false);
    expect(notify).toHaveBeenCalledOnce();
});

it('uses the same shared prefix summary as the request after a fork', () => {
    const { result } = renderHook(() =>
        useRestoreConversationAttachments([message, recent], 'space', [], { [boundary.id]: boundary })
    );
    expect(result.current.blocked).toBe(false);
});

it('warns and allows a historical edit when an earlier upload failed', () => {
    state.attachmentLoadingState.upload = { loading: false, error: 'Offline' };
    const { result } = renderHook(() => useRestoreConversationAttachments([message, recent, boundary], 'space'));
    expect(result.current.blocked).toBe(false);
    expect(notify).not.toHaveBeenCalled();
    act(() => {
        expect(result.current.checkHistory([message])).toBe(true);
    });
    expect(notify).toHaveBeenCalledOnce();
});
