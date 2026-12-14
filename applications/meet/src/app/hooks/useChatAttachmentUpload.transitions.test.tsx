import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import type { LexicalEditor } from 'lexical';
import { $getRoot, $getSelection, $isRangeSelection } from 'lexical';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { NotificationsManager } from '@proton/app-context/notifications/manager';
import { NotificationsContext } from '@proton/app-context/notifications/notificationsContext';
import { ConnectionError, RateLimitedError, ValidationError } from '@proton/drive/sdk';
import { chatAndReactionsReducer } from '@proton/meet/store/slices/chatAndReactionsSlice';
import { participantsReducer } from '@proton/meet/store/slices/participants/participantsSlice';
import { sortedParticipantsReducer } from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { meetUserReducer } from '@proton/meet/store/slices/userSlice';
import type { MeetChatAttachment } from '@proton/meet/types/types';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import { ChatMessage } from '../components/ChatMessage/ChatMessage';
import { CHAT_ATTACHMENT_MAX_SIZE } from '../constants';
import type { UploadedChatAttachment } from '../utils/chatAttachments/uploadChatAttachment';
import { clearChatUploads, getChatUploadState } from '../utils/chatAttachments/uploadStore';

vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => true }));
vi.mock('emoji-mart', () => ({ Picker: class {} }));
vi.mock('@proton/drive/sdk', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    // The sender's link opens in the background once the upload finishes; these transitions never need it.
    getDrive: () => ({ experimental: { authURLAccess: () => new Promise(() => {}) } }),
}));

const uploadMocks = vi.hoisted(() => ({ uploadChatAttachment: vi.fn(), trashChatAttachment: vi.fn(async () => {}) }));
vi.mock('../utils/chatAttachments/uploadChatAttachment', () => uploadMocks);

const reportMeetError = vi.hoisted(() => vi.fn());
vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({ useMeetErrorReporting: () => ({ reportMeetError }) }));

vi.mock('@proton/components/components/liveAnnouncer/useAnnounce', () => ({ useAnnounce: () => vi.fn() }));

const ATTACHMENT: MeetChatAttachment = {
    url: 'https://drive.proton.me/urls/ABC123#Gen3ratedPw',
    expires: 1_800_000_000,
};
const UPLOADED: UploadedChatAttachment = { attachment: ATTACHMENT, nodeUid: 'node-1' };
const THREAD_KEY = 'thread:r1';

type OnMessageSend = (message: string, attachment?: MeetChatAttachment) => Promise<boolean>;

const notificationsManager = { createNotification: vi.fn() } as unknown as NotificationsManager;

type StateName = 'idle' | 'uploading' | 'uploaded' | 'failed' | 'rejected' | 'rateLimited' | 'sending';

type EventName =
    | 'attachPick'
    | 'attachEmpty'
    | 'attachTooLarge'
    | 'remove'
    | 'cancel'
    | 'retry'
    | 'retryThenResolve'
    | 'send'
    | 'sendFailing'
    | 'resolve'
    | 'rejectTransient'
    | 'rejectNonTransient'
    | 'rejectRateLimited'
    | 'rejectStorageFull'
    | 'type'
    | 'unmountThenResolve'
    | 'unmountThenRejectNonTransient'
    | 'unmountRemount'
    | 'unmountRemountThenResolve'
    | 'unmountRemountCancel'
    | 'unmountRemountRetry'
    | 'unmountRemountSend'
    | 'unmountThenLeave'
    | 'threadUnmountRemountThenResolve'
    | 'threadAttach'
    | 'cancelThenLateResolve'
    | 'cancelAttachThenLateResolve'
    | 'leave'
    | 'leaveThenLateResolve';

interface Effects {
    started?: number;
    aborted?: boolean;
    sent?: number;
    reported?: number;
    trashed?: number;
    threadNext?: string;
}

interface Row extends Effects {
    from: StateName;
    event: EventName;
    next: string;
}

const row = (from: StateName, event: EventName, next: string, effects: Effects = {}): Row => ({
    from,
    event,
    next,
    ...effects,
});

const TRANSITIONS: Row[] = [
    row('idle', 'attachPick', 'uploading:new.txt', { started: 1 }),
    row('idle', 'attachEmpty', 'idle'),
    row('idle', 'attachTooLarge', 'rejected'),
    row('idle', 'threadUnmountRemountThenResolve', 'idle', {
        started: 1,
        threadNext: 'uploaded:thread.txt',
    }),

    row('uploading', 'attachPick', 'uploading:notes.txt'),
    row('uploading', 'send', 'uploading:notes.txt'),
    row('uploading', 'cancel', 'idle', { aborted: true }),
    row('uploading', 'cancelThenLateResolve', 'idle', { aborted: true, trashed: 1 }),
    row('uploading', 'cancelAttachThenLateResolve', 'uploading:new.txt', { started: 1, aborted: true, trashed: 1 }),
    row('uploading', 'resolve', 'uploaded:notes.txt'),
    row('uploading', 'rejectTransient', 'failed:uploadFailed:notes.txt'),
    row('uploading', 'rejectNonTransient', 'failed:uploadFailed:notes.txt', { reported: 1 }),
    row('uploading', 'rejectRateLimited', 'failed:rateLimited:notes.txt'),
    row('uploading', 'rejectStorageFull', 'failed:notEnoughStorage:notes.txt'),
    row('uploading', 'unmountThenResolve', 'uploaded:notes.txt'),
    row('uploading', 'unmountThenRejectNonTransient', 'failed:uploadFailed:notes.txt', { reported: 1 }),
    row('uploading', 'unmountRemount', 'uploading:notes.txt'),
    row('uploading', 'unmountRemountThenResolve', 'uploaded:notes.txt'),
    row('uploading', 'unmountRemountCancel', 'idle', { aborted: true }),
    row('uploading', 'unmountThenLeave', 'idle', { aborted: true }),
    row('uploading', 'threadAttach', 'uploading:notes.txt', { started: 1, threadNext: 'uploading:thread.txt' }),
    row('uploading', 'leave', 'idle', { aborted: true }),
    row('uploading', 'leaveThenLateResolve', 'idle', { aborted: true, trashed: 1 }),

    row('uploaded', 'attachPick', 'uploaded:notes.txt'),
    row('uploaded', 'remove', 'idle', { trashed: 1 }),
    row('uploaded', 'send', 'idle', { sent: 1 }),
    row('uploaded', 'sendFailing', 'uploaded:notes.txt', { sent: 1 }),
    row('uploaded', 'unmountRemount', 'uploaded:notes.txt'),
    row('uploaded', 'unmountRemountSend', 'idle', { sent: 1 }),
    row('uploaded', 'unmountThenLeave', 'idle', { trashed: 1 }),
    row('uploaded', 'threadAttach', 'uploaded:notes.txt', { started: 1, threadNext: 'uploading:thread.txt' }),
    row('uploaded', 'leave', 'idle', { trashed: 1 }),

    row('failed', 'attachPick', 'uploading:new.txt', { started: 1 }),
    row('failed', 'attachTooLarge', 'rejected'),
    row('failed', 'send', 'failed:uploadFailed:notes.txt'),
    row('failed', 'retry', 'uploading:notes.txt', { started: 1 }),
    row('failed', 'retryThenResolve', 'uploaded:notes.txt', { started: 1 }),
    row('failed', 'remove', 'idle'),
    row('failed', 'unmountRemount', 'failed:uploadFailed:notes.txt'),
    row('failed', 'unmountRemountRetry', 'uploading:notes.txt', { started: 1 }),
    row('failed', 'unmountThenLeave', 'idle'),
    row('failed', 'leave', 'idle'),

    row('rateLimited', 'send', 'failed:rateLimited:notes.txt'),
    row('rateLimited', 'retry', 'uploading:notes.txt', { started: 1 }),
    row('rateLimited', 'retryThenResolve', 'uploaded:notes.txt', { started: 1 }),
    row('rateLimited', 'remove', 'idle'),
    row('rateLimited', 'unmountRemount', 'failed:rateLimited:notes.txt'),

    row('rejected', 'attachPick', 'uploading:new.txt', { started: 1 }),
    row('rejected', 'attachTooLarge', 'rejected'),
    row('rejected', 'send', 'rejected'),
    row('rejected', 'unmountRemount', 'rejected'),
    row('rejected', 'leave', 'idle'),

    row('idle', 'type', 'idle'),
    row('uploading', 'type', 'uploading:notes.txt'),
    row('uploaded', 'type', 'uploaded:notes.txt'),
    row('failed', 'type', 'failed:uploadFailed:notes.txt'),
    row('rejected', 'type', 'idle'),
    row('rateLimited', 'type', 'failed:rateLimited:notes.txt'),
    row('sending', 'type', 'sending:notes.txt'),
];

interface PendingUpload {
    signal: AbortSignal;
    resolve: (value: UploadedChatAttachment) => void;
    reject: (error: unknown) => void;
}

const pendingUploads: PendingUpload[] = [];
const environment = { sendResult: true, uploadHonoursAbort: true };
const sendMain = vi.fn<OnMessageSend>(async () => environment.sendResult);
const sendThread = vi.fn<OnMessageSend>(async () => true);

interface Mounted {
    container: HTMLElement;
    unmount: () => void;
}

let main: Mounted;

const mountComposer = (variant: 'default' | 'thread'): Mounted => {
    const store = configureStore({
        reducer: {
            ...chatAndReactionsReducer,
            ...participantsReducer,
            ...sortedParticipantsReducer,
            ...meetUserReducer,
        },
        preloadedState: { meetUser: { isGuest: false, guestBackgroundId: null } },
    });
    const isThread = variant === 'thread';

    return render(
        <Provider context={ProtonStoreContext} store={store}>
            <NotificationsContext.Provider value={notificationsManager}>
                <ChatMessage
                    onMessageSend={isThread ? sendThread : sendMain}
                    variant={variant}
                    rootMessageId={isThread ? 'r1' : undefined}
                    autoFocus={false}
                />
            </NotificationsContext.Provider>
        </Provider>
    );
};

const flush = () =>
    act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
    });

const attach = async (composer: Mounted, file: File) => {
    fireEvent.change(within(composer.container).getByTestId('chat-attachment-input'), { target: { files: [file] } });
    await flush();
};

const click = async (composer: Mounted, name: string) => {
    fireEvent.click(within(composer.container).getByRole('button', { name }));
    await flush();
};

const clickSend = (composer: Mounted) =>
    click(composer, composer === main ? 'Send an encrypted message' : 'Send reply');

const file = (name: string, size = 5) => {
    const value = new File(['x'], name);
    Object.defineProperty(value, 'size', { value: size });
    return value;
};

const describeState = (composerKey: string) => {
    const state = getChatUploadState(composerKey);

    if (state.status === 'idle' || state.status === 'rejected') {
        return state.status;
    }

    if (state.status === 'failed') {
        return `failed:${state.error}:${state.file.name}`;
    }

    return `${state.status}:${state.file.name}`;
};

const resolveUpload = async (upload = pendingUploads[pendingUploads.length - 1]) => {
    upload.resolve(UPLOADED);
    await flush();
};

const rejectTransient = async () => {
    pendingUploads[pendingUploads.length - 1].reject(new ConnectionError('offline'));
    await flush();
};

const rejectNonTransient = async () => {
    pendingUploads[pendingUploads.length - 1].reject(new TypeError('Failed to fetch'));
    await flush();
};

const rejectLatest = async (error: unknown) => {
    pendingUploads[pendingUploads.length - 1].reject(error);
    await flush();
};

// Lexical has no `beforeinput` in happy-dom, so text goes in through the editor API.
const type = async (composer: Mounted, text: string) => {
    const field = within(composer.container).getByRole('combobox', { name: 'Message' });
    const editor = (field as unknown as { __lexicalEditor: LexicalEditor }).__lexicalEditor;

    await act(async () => {
        editor.update(() => {
            $getRoot().selectEnd();
            const selection = $getSelection();

            if ($isRangeSelection(selection)) {
                selection.insertText(text);
            }
        });
    });
};

const reach = async (from: StateName) => {
    if (from === 'idle') {
        return;
    }

    if (from === 'rejected') {
        await attach(main, file('huge.txt', CHAT_ATTACHMENT_MAX_SIZE + 1));
        return;
    }

    await attach(main, file('notes.txt'));

    if (from === 'uploaded') {
        await resolveUpload();
    } else if (from === 'failed') {
        await rejectTransient();
    } else if (from === 'rateLimited') {
        await rejectLatest(new RateLimitedError('Too many requests'));
    } else if (from === 'sending') {
        await resolveUpload();
        sendMain.mockReturnValueOnce(new Promise(() => {}));
        await clickSend(main);
    }
};

const leave = async () => {
    act(() => clearChatUploads());
    await flush();
};

const unmountRemount = () => {
    main.unmount();
    main = mountComposer('default');
};

const EVENTS: Record<EventName, () => Promise<void>> = {
    attachPick: () => attach(main, file('new.txt')),
    attachEmpty: () => attach(main, file('empty.txt', 0)),
    attachTooLarge: () => attach(main, file('huge.txt', CHAT_ATTACHMENT_MAX_SIZE + 1)),
    remove: () => click(main, 'Remove attachment'),
    cancel: () => click(main, 'Cancel upload'),
    retry: () => click(main, 'Retry'),
    retryThenResolve: async () => {
        await click(main, 'Retry');
        await resolveUpload();
    },
    send: () => clickSend(main),
    sendFailing: async () => {
        environment.sendResult = false;
        await clickSend(main);
    },
    resolve: () => resolveUpload(),
    rejectTransient,
    rejectNonTransient,
    rejectRateLimited: () => rejectLatest(new RateLimitedError('Too many requests')),
    rejectStorageFull: () =>
        rejectLatest(new ValidationError('Not enough space', API_CUSTOM_ERROR_CODES.INSUFFICIENT_STORAGE)),
    type: () => type(main, 'Hi'),
    unmountThenResolve: async () => {
        main.unmount();
        await resolveUpload();
        main = mountComposer('default');
    },
    unmountThenRejectNonTransient: async () => {
        main.unmount();
        await rejectNonTransient();
        main = mountComposer('default');
    },
    unmountRemount: async () => unmountRemount(),
    unmountRemountCancel: async () => {
        unmountRemount();
        await click(main, 'Cancel upload');
    },
    unmountRemountThenResolve: async () => {
        unmountRemount();
        await resolveUpload();
    },
    unmountRemountRetry: async () => {
        unmountRemount();
        await click(main, 'Retry');
    },
    unmountRemountSend: async () => {
        unmountRemount();
        await clickSend(main);
    },
    unmountThenLeave: async () => {
        main.unmount();
        await leave();
        main = mountComposer('default');
    },
    threadUnmountRemountThenResolve: async () => {
        const thread = mountComposer('thread');
        await attach(thread, file('thread.txt'));
        thread.unmount();
        mountComposer('thread');
        await resolveUpload();
    },
    threadAttach: async () => {
        await attach(mountComposer('thread'), file('thread.txt'));
    },
    cancelThenLateResolve: async () => {
        environment.uploadHonoursAbort = false;
        await click(main, 'Cancel upload');
        await resolveUpload();
    },
    cancelAttachThenLateResolve: async () => {
        environment.uploadHonoursAbort = false;
        const [cancelledUpload] = pendingUploads;
        await click(main, 'Cancel upload');
        await attach(main, file('new.txt'));
        await resolveUpload(cancelledUpload);
    },
    leave,
    leaveThenLateResolve: async () => {
        environment.uploadHonoursAbort = false;
        act(() => clearChatUploads());
        await resolveUpload();
    },
};

describe('chat attachment upload transitions', () => {
    beforeEach(() => {
        pendingUploads.length = 0;
        environment.sendResult = true;
        environment.uploadHonoursAbort = true;
        uploadMocks.uploadChatAttachment.mockImplementation(
            ({ signal }: { signal: AbortSignal }) =>
                new Promise((resolve, reject) => {
                    pendingUploads.push({ signal, resolve, reject });
                    signal.addEventListener('abort', () => {
                        if (environment.uploadHonoursAbort) {
                            reject(new DOMException('aborted', 'AbortError'));
                        }
                    });
                })
        );
        main = mountComposer('default');
    });

    afterEach(() => {
        cleanup();
        clearChatUploads();
        vi.clearAllMocks();
    });

    it.each(TRANSITIONS)(
        '$from + $event -> $next',
        async ({
            from,
            event,
            next,
            started = 0,
            aborted = false,
            sent = 0,
            reported = 0,
            trashed = 0,
            threadNext,
        }) => {
            await reach(from);
            const startedBefore = uploadMocks.uploadChatAttachment.mock.calls.length;
            const trashedBefore = uploadMocks.trashChatAttachment.mock.calls.length;
            sendMain.mockClear();
            sendThread.mockClear();

            await EVENTS[event]();

            expect(describeState('main')).toBe(next);
            expect(uploadMocks.uploadChatAttachment.mock.calls.length - startedBefore).toBe(started);
            expect(pendingUploads.some(({ signal }) => signal.aborted)).toBe(aborted);
            expect(sendMain).toHaveBeenCalledTimes(sent);
            expect(sendThread).not.toHaveBeenCalled();
            expect(reportMeetError).toHaveBeenCalledTimes(reported);
            expect(uploadMocks.trashChatAttachment.mock.calls.length - trashedBefore).toBe(trashed);

            if (threadNext) {
                expect(describeState(THREAD_KEY)).toBe(threadNext);
            }

            if (sent) {
                expect(sendMain).toHaveBeenCalledWith('', ATTACHMENT);
            }
        }
    );

    it.each(['uploading', 'uploaded'] as const)(
        'tells the user to send or remove the file when attaching while %s',
        async (from) => {
            await reach(from);
            vi.mocked(notificationsManager.createNotification).mockClear();

            await attach(main, file('new.txt'));

            expect(notificationsManager.createNotification).toHaveBeenCalledWith(
                expect.objectContaining({ type: 'error', text: 'Send or remove the attached file first' })
            );
        }
    );

    it('does not report a ValidationError upload failure', async () => {
        await reach('uploading');
        pendingUploads[0].reject(new ValidationError('Name too long'));
        await flush();

        expect(describeState('main')).toBe('failed:uploadFailed:notes.txt');
        expect(reportMeetError).not.toHaveBeenCalled();
    });

    it('reports the error code of an unexpected upload failure', async () => {
        await reach('uploading');
        pendingUploads[0].reject(Object.assign(new TypeError('Failed to fetch'), { code: 42 }));
        await flush();

        expect(reportMeetError).toHaveBeenCalledWith('Failed to upload a chat attachment', {
            context: { errorName: 'TypeError', errorCode: 42 },
        });
    });
});
