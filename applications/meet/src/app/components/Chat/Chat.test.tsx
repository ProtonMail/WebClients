import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

import { breakoutRoomsReducer } from '@proton/meet/store/slices/breakoutRoomsSlice';
import { addChatMessages, chatAndReactionsReducer } from '@proton/meet/store/slices/chatAndReactionsSlice';
import { currentMeetingReducer } from '@proton/meet/store/slices/currentMeeting';
import { meetingInfoModelReducer } from '@proton/meet/store/slices/meetingInfoModel';
import {
    participantsReducer,
    setLocalParticipantIdentity,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { MeetingSideBars, toggleSideBarState, uiStateReducer } from '@proton/meet/store/slices/uiStateSlice';
import type { MeetChatMessage } from '@proton/meet/types/types';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { Chat } from './Chat';

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: () => false,
}));

vi.mock('@proton/theme/ThemeProvider', () => ({
    useTheme: () => ({ information: { motionMode: 'no-preference', features: { animations: false } } }),
}));

vi.mock('../../hooks/bridges/useChatMessage', () => ({
    useChatMessage: () => ({ sendMessage: vi.fn() }),
}));

vi.mock('../ChatItem/ChatItem', () => ({
    ChatItem: ({ item }: { item: MeetChatMessage }) => <p>{item.message}</p>,
}));

vi.mock('../ChatMessage/ChatMessage', () => ({
    ChatMessage: () => <input aria-label="Message" />,
}));

const LOCAL_IDENTITY = 'local';
const REMOTE_IDENTITY = 'remote';
const CLIENT_HEIGHT = 400;

const observers = new Set<FakeResizeObserver>();

class FakeResizeObserver {
    private targets = new Set<Element>();

    constructor(private callback: ResizeObserverCallback) {}

    observe(target: Element) {
        this.targets.add(target);
        observers.add(this);
    }

    disconnect() {
        observers.delete(this);
    }

    notifyGrowthOf(element: Element) {
        if ([...this.targets].some((target) => target.contains(element))) {
            this.callback([], this as unknown as ResizeObserver);
        }
    }
}

const remoteMessage = (id: string, timestamp: number): MeetChatMessage =>
    ({
        id,
        type: 'message',
        identity: REMOTE_IDENTITY,
        timestamp,
        message: `Message ${id}`,
        seen: true,
    }) as MeetChatMessage;

const stubScrollLayout = (scrollContainer: HTMLElement) => {
    let scrollHeight = 1000;
    let scrollTop = scrollHeight - CLIENT_HEIGHT;
    Object.defineProperties(scrollContainer, {
        clientHeight: { configurable: true, get: () => CLIENT_HEIGHT },
        scrollHeight: { configurable: true, get: () => scrollHeight },
        scrollTop: {
            configurable: true,
            get: () => scrollTop,
            set: (value: number) => {
                scrollTop = Math.max(0, Math.min(value, scrollHeight - CLIENT_HEIGHT));
            },
        },
    });
    return {
        growContent: (by: number) => {
            scrollHeight += by;
        },
    };
};

const renderOpenChat = () => {
    const store = configureStore({
        reducer: {
            ...chatAndReactionsReducer,
            ...uiStateReducer,
            ...participantsReducer,
            ...currentMeetingReducer,
            ...breakoutRoomsReducer,
            ...meetingInfoModelReducer,
        },
        middleware: (getDefaultMiddleware) => getDefaultMiddleware({ serializableCheck: false }),
    });
    store.dispatch(setLocalParticipantIdentity(LOCAL_IDENTITY));
    store.dispatch(addChatMessages([remoteMessage('1', 1), remoteMessage('2', 2)]));
    store.dispatch(toggleSideBarState(MeetingSideBars.Chat));

    render(
        <Provider context={ProtonStoreContext} store={store}>
            <Chat />
        </Provider>
    );

    const messageList = screen.getByRole('list', { name: 'Chat messages' });
    const scrollContainer = messageList.closest('section') as HTMLElement;
    const { growContent } = stubScrollLayout(scrollContainer);

    return {
        store,
        scrollContainer,
        getRows: () => within(messageList).getAllByRole('listitem'),
        growRow: (row: HTMLElement, by: number) => {
            growContent(by);
            act(() => observers.forEach((observer) => observer.notifyGrowthOf(row)));
        },
        scrollTo: (top: number) => {
            scrollContainer.scrollTop = top;
            fireEvent.scroll(scrollContainer);
        },
    };
};

const distanceFromBottom = (element: HTMLElement) => element.scrollHeight - element.scrollTop - element.clientHeight;

describe('Chat', () => {
    beforeEach(() => {
        vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    });

    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
    });

    it('keeps the bottom message fully in view when its row grows while the reader is at the bottom', () => {
        const { scrollContainer, getRows, growRow } = renderOpenChat();

        growRow(getRows()[1], 30);

        expect(distanceFromBottom(scrollContainer)).toBe(0);
    });

    it('keeps a newly arrived bottom message fully in view when its row grows', () => {
        const { store, scrollContainer, getRows, growRow } = renderOpenChat();
        act(() => {
            store.dispatch(addChatMessages([remoteMessage('3', 3)]));
        });

        growRow(getRows()[2], 30);

        expect(distanceFromBottom(scrollContainer)).toBe(0);
    });

    it('leaves the reader in place when a row above the bottom one grows', () => {
        const { scrollContainer, getRows, growRow } = renderOpenChat();
        const scrollTopBefore = scrollContainer.scrollTop;

        growRow(getRows()[0], 30);

        expect(scrollContainer.scrollTop).toBe(scrollTopBefore);
    });

    it('leaves a reader who scrolled up where they are when a row grows', () => {
        const { scrollContainer, getRows, growRow, scrollTo } = renderOpenChat();
        scrollTo(200);

        growRow(getRows()[1], 30);

        expect(scrollContainer.scrollTop).toBe(200);
    });
});
