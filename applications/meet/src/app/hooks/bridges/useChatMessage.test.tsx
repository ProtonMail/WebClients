import type { ReactNode } from 'react';
import { Provider } from 'react-redux';

import { useRoomContext } from '@livekit/components-react';
import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';
import type { Mock } from 'vitest';

import type { MeetState } from '@proton/meet/store/rootReducer';
import {
    addChatMessages,
    chatAndReactionsReducer,
    selectChatMessages,
} from '@proton/meet/store/slices/chatAndReactionsSlice';
import {
    mergeParticipantDecryptedNameMap,
    participantsReducer,
} from '@proton/meet/store/slices/participants/participantsSlice';
import {
    setSortedParticipantIdentities,
    sortedParticipantsReducer,
} from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { uiStateReducer } from '@proton/meet/store/slices/uiStateSlice';
import { getMentionToken } from '@proton/meet/utils/mentions/mentionToken';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';
import { useFlag } from '@proton/unleash/useFlag';

import { CHAT_MESSAGE_MAX_LENGTH } from '../../constants';
import { MeetCoreClientContext } from '../../contexts/MeetCoreClientContext';
import type { ChatComposeResultData, MeetCoreClient } from '../../wasm/MeetCoreClient';
import { useChatMessage } from './useChatMessage';

vi.mock('@livekit/components-react', () => ({
    useRoomContext: vi.fn(),
}));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: vi.fn(),
}));

vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({
    useMeetErrorReporting: vi.fn().mockReturnValue({ reportMeetError: vi.fn() }),
}));

const { createNotification } = vi.hoisted(() => ({ createNotification: vi.fn() }));

vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: vi.fn().mockReturnValue({ createNotification }),
}));

// Resolve retry delays immediately so retry attempts don't incur real waits.
vi.mock('@proton/shared/lib/helpers/promise', () => ({
    wait: vi.fn().mockResolvedValue(undefined),
}));

const ATTACHMENT = { url: 'https://drive.proton.me/urls/ABC123#pw', expires: 1_800_000_000 };

const LOCAL = 'aaaaaaaa-1111-2222-3333-444444444444';
const ALICE = 'bbbbbbbb-1111-2222-3333-444444444444';

const createMockRoom = () => ({
    localParticipant: {
        identity: LOCAL,
        publishData: vi.fn().mockResolvedValue(undefined),
    },
});

const createMeetCoreClient = (overrides: Partial<MeetCoreClient> = {}): MeetCoreClient =>
    ({
        composeChatMessage: vi.fn(),
        encryptMessage: vi.fn(),
        ...overrides,
    }) as unknown as MeetCoreClient;

const createStore = () =>
    configureStore({
        reducer: {
            ...chatAndReactionsReducer,
            ...uiStateReducer,
            ...participantsReducer,
            ...sortedParticipantsReducer,
        },
    });

type TestStore = ReturnType<typeof createStore>;

// The test store only wires up the reducers useChatMessage touches, so cast its partial state for the full-state selectors.
const getMessages = (store: TestStore) => selectChatMessages(store.getState() as unknown as MeetState);

const createWrapper = (store: TestStore, client: MeetCoreClient) =>
    function Wrapper({ children }: { children: ReactNode }) {
        return (
            <Provider context={ProtonStoreContext} store={store}>
                <MeetCoreClientContext.Provider value={client}>{children}</MeetCoreClientContext.Provider>
            </Provider>
        );
    };

const useRoomContextMock = useRoomContext as Mock;
const useFlagMock = useFlag as Mock;

const composeResult = (overrides: Partial<ChatComposeResultData['local_echo']> = {}): ChatComposeResultData =>
    ({
        payload: new Uint8Array([1, 2, 3]),
        local_echo: {
            id: 'echo-1',
            text: 'Hello',
            received_at_ms: 1_000n,
            ...overrides,
        },
    }) as unknown as ChatComposeResultData;

describe('useChatMessage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('sendMessage - new chat handling', () => {
        beforeEach(() => {
            useFlagMock.mockReturnValue(true);
        });

        it('should compose, optimistically add, publish and mark the message as sent', async () => {
            const room = createMockRoom();
            useRoomContextMock.mockReturnValue(room);

            const store = createStore();
            const composeChatMessage = vi.fn().mockResolvedValue(composeResult());
            const client = createMeetCoreClient({ composeChatMessage });

            const { result } = renderHook(() => useChatMessage(), { wrapper: createWrapper(store, client) });

            let returnValue: boolean | undefined;
            await act(async () => {
                returnValue = await result.current.sendMessage('Hello');
            });

            expect(returnValue).toBe(true);
            expect(composeChatMessage).toHaveBeenCalledWith('Hello', undefined, undefined, undefined);
            expect(room.localParticipant.publishData).toHaveBeenCalledWith(expect.any(Uint8Array), { reliable: true });

            expect(getMessages(store)).toEqual([
                expect.objectContaining({
                    id: 'echo-1',
                    message: 'Hello',
                    identity: LOCAL,
                    seen: true,
                    type: 'message',
                    status: 'sent',
                }),
            ]);
        });

        it('should pass the mention tokens produced by the composer through unchanged', async () => {
            const room = createMockRoom();
            useRoomContextMock.mockReturnValue(room);

            const store = createStore();
            const composeChatMessage = vi.fn().mockResolvedValue(composeResult());
            const client = createMeetCoreClient({ composeChatMessage });

            const { result } = renderHook(() => useChatMessage(), { wrapper: createWrapper(store, client) });

            await act(async () => {
                await result.current.sendMessage(`${getMentionToken(ALICE)} confirm the date?`);
            });

            expect(composeChatMessage).toHaveBeenCalledWith(
                `[participant_uuid:${ALICE}] confirm the date?`,
                undefined,
                undefined,
                undefined
            );
        });

        it('should leave a typed name that was never picked from the suggestion list as plain text', async () => {
            const room = createMockRoom();
            useRoomContextMock.mockReturnValue(room);

            const store = createStore();
            store.dispatch(mergeParticipantDecryptedNameMap({ [ALICE]: 'Alice Nguyen' }));
            store.dispatch(setSortedParticipantIdentities([ALICE]));

            const composeChatMessage = vi.fn().mockResolvedValue(composeResult());
            const client = createMeetCoreClient({ composeChatMessage });

            const { result } = renderHook(() => useChatMessage(), { wrapper: createWrapper(store, client) });

            await act(async () => {
                await result.current.sendMessage('@Alice Nguyen confirm the date?');
            });

            expect(composeChatMessage).toHaveBeenCalledWith(
                '@Alice Nguyen confirm the date?',
                undefined,
                undefined,
                undefined
            );
        });

        it('should apply the character limit to the stored tokens rather than the displayed names', async () => {
            const room = createMockRoom();
            useRoomContextMock.mockReturnValue(room);

            const store = createStore();
            const composeChatMessage = vi.fn().mockResolvedValue(composeResult());
            const client = createMeetCoreClient({ composeChatMessage });

            const { result } = renderHook(() => useChatMessage(), { wrapper: createWrapper(store, client) });

            const token = getMentionToken(ALICE);
            const content = `${token} ${'a'.repeat(CHAT_MESSAGE_MAX_LENGTH - token.length)}`;

            let returnValue: boolean | undefined;
            await act(async () => {
                returnValue = await result.current.sendMessage(content);
            });

            expect(returnValue).toBe(false);
            expect(composeChatMessage).not.toHaveBeenCalled();
            expect(createNotification).toHaveBeenCalledWith(
                expect.objectContaining({ key: 'chat-message-too-long', type: 'error' })
            );
        });

        it('should send a message whose tokens bring it exactly to the limit', async () => {
            const room = createMockRoom();
            useRoomContextMock.mockReturnValue(room);

            const store = createStore();
            const composeChatMessage = vi.fn().mockResolvedValue(composeResult());
            const client = createMeetCoreClient({ composeChatMessage });

            const { result } = renderHook(() => useChatMessage(), { wrapper: createWrapper(store, client) });

            const token = getMentionToken(ALICE);
            const content = `${token} ${'a'.repeat(CHAT_MESSAGE_MAX_LENGTH - token.length - 1)}`;

            let returnValue: boolean | undefined;
            await act(async () => {
                returnValue = await result.current.sendMessage(content);
            });

            expect(returnValue).toBe(true);
        });

        it('should retry publishing and mark the message as sent once publishing succeeds', async () => {
            const room = createMockRoom();
            room.localParticipant.publishData = vi
                .fn()
                .mockRejectedValueOnce(new Error('network'))
                .mockRejectedValueOnce(new Error('network'))
                .mockResolvedValue(undefined);
            useRoomContextMock.mockReturnValue(room);

            const store = createStore();
            const composeChatMessage = vi.fn().mockResolvedValue(composeResult());
            const client = createMeetCoreClient({ composeChatMessage });

            const { result } = renderHook(() => useChatMessage(), { wrapper: createWrapper(store, client) });

            let returnValue: boolean | undefined;
            await act(async () => {
                returnValue = await result.current.sendMessage('Hello');
            });

            expect(returnValue).toBe(true);
            expect(room.localParticipant.publishData).toHaveBeenCalledTimes(3);
            expect(getMessages(store)[0]).toEqual(expect.objectContaining({ id: 'echo-1', status: 'sent' }));
        });

        it('should mark the message as failed when publishing fails on every attempt', async () => {
            const room = createMockRoom();
            room.localParticipant.publishData = vi.fn().mockRejectedValue(new Error('network'));
            useRoomContextMock.mockReturnValue(room);

            const store = createStore();
            const composeChatMessage = vi.fn().mockResolvedValue(composeResult());
            const client = createMeetCoreClient({ composeChatMessage });

            const { result } = renderHook(() => useChatMessage(), { wrapper: createWrapper(store, client) });

            await act(async () => {
                await result.current.sendMessage('Hello');
            });

            expect(room.localParticipant.publishData).toHaveBeenCalledTimes(3);
            expect(getMessages(store)[0]).toEqual(expect.objectContaining({ id: 'echo-1', status: 'failed' }));
        });

        it('should pass reply options to compose and the optimistic message', async () => {
            const room = createMockRoom();
            useRoomContextMock.mockReturnValue(room);

            const store = createStore();
            const composeChatMessage = vi
                .fn()
                .mockResolvedValue(composeResult({ in_reply_to_id: 'msg-1', topic_id: 'msg-1' }));
            const client = createMeetCoreClient({ composeChatMessage });

            const { result } = renderHook(() => useChatMessage(), { wrapper: createWrapper(store, client) });

            await act(async () => {
                await result.current.sendMessage('Hello', { replyToId: 'msg-1', topicId: 'msg-1' });
            });

            expect(composeChatMessage).toHaveBeenCalledWith('Hello', 'msg-1', 'msg-1', undefined);
            expect(getMessages(store)[0]).toEqual(expect.objectContaining({ inReplyToId: 'msg-1', topicId: 'msg-1' }));
        });

        it('should send an attachment without a caption', async () => {
            const room = createMockRoom();
            useRoomContextMock.mockReturnValue(room);

            const store = createStore();
            const composeChatMessage = vi.fn().mockResolvedValue(composeResult({ text: undefined }));
            const client = createMeetCoreClient({ composeChatMessage });

            const { result } = renderHook(() => useChatMessage(), { wrapper: createWrapper(store, client) });

            let returnValue: boolean | undefined;
            await act(async () => {
                returnValue = await result.current.sendMessage('   ', undefined, ATTACHMENT);
            });

            expect(returnValue).toBe(true);
            expect(composeChatMessage).toHaveBeenCalledWith('', undefined, undefined, ATTACHMENT);
            expect(getMessages(store)).toEqual([expect.objectContaining({ message: '', attachment: ATTACHMENT })]);
        });

        it('should not send an empty message without an attachment', async () => {
            const room = createMockRoom();
            useRoomContextMock.mockReturnValue(room);

            const store = createStore();
            const composeChatMessage = vi.fn().mockResolvedValue(composeResult());
            const client = createMeetCoreClient({ composeChatMessage });

            const { result } = renderHook(() => useChatMessage(), { wrapper: createWrapper(store, client) });

            let returnValue: boolean | undefined;
            await act(async () => {
                returnValue = await result.current.sendMessage('   ');
            });

            expect(returnValue).toBe(false);
            expect(composeChatMessage).not.toHaveBeenCalled();
        });

        it('should not send messages that exceed the maximum character count', async () => {
            const room = createMockRoom();
            useRoomContextMock.mockReturnValue(room);

            const store = createStore();
            const composeChatMessage = vi.fn().mockResolvedValue(composeResult());
            const client = createMeetCoreClient({ composeChatMessage });

            const { result } = renderHook(() => useChatMessage(), { wrapper: createWrapper(store, client) });

            let returnValue: boolean | undefined;
            await act(async () => {
                returnValue = await result.current.sendMessage('a'.repeat(CHAT_MESSAGE_MAX_LENGTH + 1));
            });

            expect(returnValue).toBe(false);
            expect(composeChatMessage).not.toHaveBeenCalled();
            expect(getMessages(store)).toEqual([]);
        });

        it('should send a message at the limit that only exceeds it through surrounding whitespace', async () => {
            const room = createMockRoom();
            useRoomContextMock.mockReturnValue(room);

            const store = createStore();
            const text = 'a'.repeat(CHAT_MESSAGE_MAX_LENGTH);
            const composeChatMessage = vi.fn().mockResolvedValue(composeResult({ text }));
            const client = createMeetCoreClient({ composeChatMessage });

            const { result } = renderHook(() => useChatMessage(), { wrapper: createWrapper(store, client) });

            let returnValue: boolean | undefined;
            await act(async () => {
                returnValue = await result.current.sendMessage(`  ${text}  `);
            });

            expect(returnValue).toBe(true);
            expect(composeChatMessage).toHaveBeenCalledWith(text, undefined, undefined, undefined);
        });
    });

    describe('sendMessage - legacy chat handling', () => {
        beforeEach(() => {
            useFlagMock.mockReturnValue(false);
        });

        it('should encrypt, publish and add the plaintext message to the store', async () => {
            const room = createMockRoom();
            useRoomContextMock.mockReturnValue(room);

            const store = createStore();
            const encryptMessage = vi.fn().mockResolvedValue(new Uint8Array([9, 9, 9]));
            const client = createMeetCoreClient({ encryptMessage });

            const { result } = renderHook(() => useChatMessage(), { wrapper: createWrapper(store, client) });

            let returnValue: boolean | undefined;
            await act(async () => {
                returnValue = await result.current.sendMessage('Hello');
            });

            expect(returnValue).toBe(true);
            expect(encryptMessage).toHaveBeenCalledWith('Hello');
            expect(room.localParticipant.publishData).toHaveBeenCalledWith(expect.any(Uint8Array), { reliable: true });

            expect(getMessages(store)).toEqual([
                expect.objectContaining({
                    message: 'Hello',
                    identity: LOCAL,
                    seen: true,
                    type: 'message',
                }),
            ]);
        });
    });

    describe('send and retry by flag and content', () => {
        const CAPTION_ONLY = { message: 'Hello', attachment: undefined };
        const ATTACHMENT_ONLY = { message: '', attachment: ATTACHMENT };
        const CAPTION_AND_ATTACHMENT = { message: 'Here is the deck', attachment: ATTACHMENT };

        type Content = typeof CAPTION_ONLY | typeof ATTACHMENT_ONLY | typeof CAPTION_AND_ATTACHMENT;
        type Outcome = 'compose' | 'legacy' | 'refused';

        const TRANSITIONS: {
            event: 'send' | 'retry';
            flag: boolean;
            label: string;
            content: Content;
            outcome: Outcome;
        }[] = [
            { event: 'send', flag: false, label: 'attachment only', content: ATTACHMENT_ONLY, outcome: 'refused' },
            {
                event: 'retry',
                flag: true,
                label: 'caption and attachment',
                content: CAPTION_AND_ATTACHMENT,
                outcome: 'compose',
            },
            { event: 'retry', flag: false, label: 'caption only', content: CAPTION_ONLY, outcome: 'legacy' },
            { event: 'retry', flag: false, label: 'attachment only', content: ATTACHMENT_ONLY, outcome: 'refused' },
        ];

        it.each(TRANSITIONS)(
            '$event with the flag $flag and $label: $outcome',
            async ({ event, flag, content, outcome }) => {
                useFlagMock.mockReturnValue(flag);
                const room = createMockRoom();
                useRoomContextMock.mockReturnValue(room);

                const failedMessage = {
                    id: 'failed-1',
                    identity: LOCAL,
                    timestamp: 1_000,
                    status: 'failed' as const,
                    ...content,
                };
                const store = createStore();
                if (event === 'retry') {
                    store.dispatch(addChatMessages([failedMessage]));
                }

                const composeChatMessage = vi
                    .fn()
                    .mockResolvedValue(composeResult({ id: 'echo-2', text: content.message }));
                const encryptMessage = vi.fn().mockResolvedValue(new Uint8Array([9, 9, 9]));
                const client = createMeetCoreClient({ composeChatMessage, encryptMessage });

                const { result } = renderHook(() => useChatMessage(), { wrapper: createWrapper(store, client) });

                let returnValue: boolean | undefined;
                await act(async () => {
                    returnValue =
                        event === 'send'
                            ? await result.current.sendMessage(content.message, undefined, content.attachment)
                            : await result.current.retryMessage(failedMessage);
                });

                const messages = getMessages(store);

                if (outcome === 'refused') {
                    expect(returnValue).toBe(false);
                    expect(composeChatMessage).not.toHaveBeenCalled();
                    expect(encryptMessage).not.toHaveBeenCalled();
                    expect(room.localParticipant.publishData).not.toHaveBeenCalled();
                    expect(messages).toEqual(event === 'retry' ? [failedMessage] : []);
                    return;
                }

                expect(returnValue).toBe(true);
                expect(room.localParticipant.publishData).toHaveBeenCalledWith(expect.any(Uint8Array), {
                    reliable: true,
                });

                if (outcome === 'compose') {
                    expect(composeChatMessage).toHaveBeenCalledWith(
                        content.message,
                        undefined,
                        undefined,
                        content.attachment
                    );
                    expect(encryptMessage).not.toHaveBeenCalled();
                    expect(messages).toEqual([
                        expect.objectContaining({
                            id: 'echo-2',
                            message: content.message,
                            attachment: content.attachment,
                            status: 'sent',
                        }),
                    ]);
                    return;
                }

                expect(encryptMessage).toHaveBeenCalledWith(content.message);
                expect(composeChatMessage).not.toHaveBeenCalled();
                expect(messages).toEqual([expect.objectContaining({ message: content.message, identity: LOCAL })]);
                expect(messages[0].id).not.toBe(failedMessage.id);
            }
        );
    });

    describe('chat file sharing off', () => {
        beforeEach(() => {
            useFlagMock.mockImplementation((name: string) => name !== 'MeetChatFileSharing');
        });

        it('should refuse an attachment and still send a caption-only message', async () => {
            const room = createMockRoom();
            useRoomContextMock.mockReturnValue(room);

            const store = createStore();
            const composeChatMessage = vi.fn().mockResolvedValue(composeResult({ text: 'Hello' }));
            const client = createMeetCoreClient({ composeChatMessage });

            const { result } = renderHook(() => useChatMessage(), { wrapper: createWrapper(store, client) });

            let withAttachment: boolean | undefined;
            let captionOnly: boolean | undefined;
            await act(async () => {
                withAttachment = await result.current.sendMessage('Here is the deck', undefined, ATTACHMENT);
                captionOnly = await result.current.sendMessage('Hello');
            });

            expect(withAttachment).toBe(false);
            expect(captionOnly).toBe(true);
            expect(composeChatMessage).toHaveBeenCalledTimes(1);
            expect(composeChatMessage).toHaveBeenCalledWith('Hello', undefined, undefined, undefined);
        });
    });

    describe('discardMessage', () => {
        beforeEach(() => {
            useFlagMock.mockReturnValue(true);
        });

        it('should remove the message from the store', () => {
            const room = createMockRoom();
            useRoomContextMock.mockReturnValue(room);

            const store = createStore();
            store.dispatch(addChatMessages([{ id: 'msg-1', identity: LOCAL, message: 'Bye', timestamp: 1_000 }]));
            const client = createMeetCoreClient();

            const { result } = renderHook(() => useChatMessage(), { wrapper: createWrapper(store, client) });

            act(() => {
                result.current.discardMessage('msg-1');
            });

            expect(getMessages(store).find((m) => m.id === 'msg-1')).toBeUndefined();
        });
    });
});
