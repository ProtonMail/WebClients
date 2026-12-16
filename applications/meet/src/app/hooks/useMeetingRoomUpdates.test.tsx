import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { renderHook } from '@testing-library/react';

import { breakoutMetadataReceived, breakoutRoomsReducer } from '@proton/meet/store/slices/breakoutRoomsSlice';
import { chatAndReactionsReducer } from '@proton/meet/store/slices/chatAndReactionsSlice';
import {
    initialState as initialParticipantsState,
    participantsReducer,
} from '@proton/meet/store/slices/participants/participantsSlice';
import {
    initialState as initialSortedParticipantsState,
    sortedParticipantsReducer,
} from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import type { MeetChatMessage, ParticipantEventRecord } from '@proton/meet/types/types';
import { ParticipantEvent } from '@proton/meet/types/types';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { useMeetingRoomUpdates } from './useMeetingRoomUpdates';

const mockParticipantEvents: ParticipantEventRecord[] = [
    {
        timestamp: 1718534400,
        identity: 'test',
        eventType: ParticipantEvent.Join,
    },
];
const mockChatMessages: MeetChatMessage[] = [
    {
        timestamp: 1718534400,
        identity: 'test',
        message: 'test',
        id: 'test',
    },
];

const mockParticipantMap = {
    test: {
        ParticipantUUID: 'test',
        EncryptedDisplayName: 'encrypted-test',
    },
};

const mockParticipantNameMap = {
    test: 'test',
};

const createMockStore = (overrides?: { chatMessages?: MeetChatMessage[]; events?: ParticipantEventRecord[] }) => {
    return configureStore({
        reducer: {
            ...sortedParticipantsReducer,
            ...chatAndReactionsReducer,
            ...participantsReducer,
            ...breakoutRoomsReducer,
        },
        preloadedState: {
            sortedParticipants: {
                ...initialSortedParticipantsState,
                pageSize: 12,
            },
            meetingChatAndReactions: {
                draftMessage: '',
                chatMessages: overrides?.chatMessages ?? mockChatMessages,
                events: overrides?.events ?? mockParticipantEvents,
                raisedHands: [],
                activeReactions: {},
                reactionEventIndex: {},
            },
            participants: {
                ...initialParticipantsState,
                participantsMap: mockParticipantMap,
                participantDecryptedNameMap: mockParticipantNameMap,
            },
        },
    });
};

function createTestWrapper(store: ReturnType<typeof createMockStore>) {
    function TestWrapper({ children }: { children: React.ReactNode }) {
        return (
            <Provider context={ProtonStoreContext} store={store}>
                {children}
            </Provider>
        );
    }
    return TestWrapper;
}

const enabledFlags = vi.hoisted(() => ({ current: [] as string[] }));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: (flag: string) => enabledFlags.current.includes(flag),
}));

describe('useMeetingRoomUpdates', () => {
    beforeEach(() => {
        enabledFlags.current = [];
    });

    it('should leave join and leave events out of the chat when join and leave sounds are enabled', () => {
        enabledFlags.current = ['MeetJoinLeaveSoundsNotifications'];
        const store = createMockStore({
            events: [
                ...mockParticipantEvents,
                { timestamp: 1718534401, identity: 'test', eventType: ParticipantEvent.Leave },
            ],
        });

        const { result } = renderHook(() => useMeetingRoomUpdates(), {
            wrapper: createTestWrapper(store),
        });

        expect(result.current).toEqual(
            mockChatMessages.map((item) => ({ ...item, type: 'message' as const, name: 'test' }))
        );
    });

    it('should return the combined data of participant events and chat messages', () => {
        const store = createMockStore();

        const { result } = renderHook(() => useMeetingRoomUpdates(), {
            wrapper: createTestWrapper(store),
        });

        expect(result.current).toEqual([
            ...mockParticipantEvents.map((item) => ({ ...item, type: 'event' as const, name: 'test' })),
            ...mockChatMessages.map((item) => ({ ...item, type: 'message' as const, name: 'test' })),
        ]);
    });

    it('places a host announcement received in the room among the messages, by the time it was sent', () => {
        const store = createMockStore();
        const metadata = {
            state: 'Open' as const,
            rooms: [{ roomName: 'ABCDEFGHJK-0A1B2C', label: 'Design' }],
            allowReturnToMain: true,
            returnBy: null,
            publishedAt: 1,
            announcement: null,
        };
        store.dispatch(breakoutMetadataReceived(metadata));
        store.dispatch(
            breakoutMetadataReceived({
                ...metadata,
                publishedAt: 2,
                announcement: { id: 'announcement-1', message: 'Wrap up', sentAtMs: 1718534000 },
            })
        );

        const { result } = renderHook(() => useMeetingRoomUpdates(), {
            wrapper: createTestWrapper(store),
        });

        expect(result.current[0]).toEqual({
            type: 'announcement',
            id: 'announcement-1',
            message: 'Wrap up',
            timestamp: 1718534000,
        });
    });
});
