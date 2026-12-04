import type { ReactNode } from 'react';
import { Provider } from 'react-redux';

import { useRoomContext } from '@livekit/components-react';
import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';
import type { RemoteParticipant } from 'livekit-client';
import type { Mock } from 'vitest';

import type { MeetState } from '@proton/meet/store/rootReducer';
import {
    addChatMessages,
    chatAndReactionsReducer,
    selectChatMessageReactions,
} from '@proton/meet/store/slices/chatAndReactionsSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { MeetCoreClientContext } from '../../contexts/MeetCoreClientContext';
import { PublishableDataTypes } from '../../types';
import type { MeetCoreClient } from '../../wasm/MeetCoreClient';
import { useChatMessageReactionReceiver } from './useChatMessageReactionReceiver';

vi.mock('@livekit/components-react', () => ({
    useRoomContext: vi.fn(),
}));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: () => false,
}));

vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({
    useMeetErrorReporting: () => ({ reportMeetError: vi.fn() }),
}));

const SENDER = 'sender-participant';

const participant = { identity: SENDER } as RemoteParticipant;

const receiveReaction = async (emoji: string) => {
    const room = { on: vi.fn(), off: vi.fn() };
    (useRoomContext as Mock).mockReturnValue(room);

    const store = configureStore({ reducer: { ...chatAndReactionsReducer } });
    store.dispatch(addChatMessages([{ id: 'msg-1', identity: 'other', message: 'Hi', timestamp: 1_000 }]));

    const client = {
        decryptMessage: vi.fn().mockResolvedValue({
            sender_participant_id: SENDER,
            message: JSON.stringify({ messageId: 'msg-1', emoji }),
        }),
    } as unknown as MeetCoreClient;

    renderHook(() => useChatMessageReactionReceiver(), {
        wrapper: ({ children }: { children: ReactNode }) => (
            <Provider context={ProtonStoreContext} store={store}>
                <MeetCoreClientContext.Provider value={client}>{children}</MeetCoreClientContext.Provider>
            </Provider>
        ),
    });

    const handleDataReceived = room.on.mock.calls.find((call) => call[0] === 'dataReceived')?.[1];
    const payload = new TextEncoder().encode(JSON.stringify({ id: `${SENDER}-1`, message: 'encrypted' }));

    await act(async () => {
        handleDataReceived(payload, participant, undefined, PublishableDataTypes.ChatMessageReaction);
        // The receiver handles the packet without returning its promise, so let it settle.
        await new Promise((resolve) => setTimeout(resolve));
    });

    // The test store only wires up the chat reducer, so cast its partial state for the full-state selector.
    return selectChatMessageReactions(store.getState() as unknown as MeetState, 'msg-1');
};

describe('useChatMessageReactionReceiver', () => {
    it('adds a native emoji reaction', async () => {
        expect(await receiveReaction('👍')).toEqual({ '👍': [SENDER] });
    });

    // A reaction and its removal are the same toggle packet here, so receiving must not depend on
    // MeetLumoEmojiQuickReactions (off in this file): a flip mid-meeting would leave a chip that can't be removed.
    it('adds a Lumo emoji reaction when Lumo emoji reactions are off', async () => {
        expect(await receiveReaction('[lumo_emoji:cash]')).toEqual({ '[lumo_emoji:cash]': [SENDER] });
    });

    it('ignores a Lumo emoji reaction with an unknown id', async () => {
        expect(await receiveReaction('[lumo_emoji:unicorn]')).toEqual({});
    });
});
