import { Provider } from 'react-redux';

import { configureStore, createListenerMiddleware } from '@reduxjs/toolkit';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { LiveAnnouncerProvider } from '@proton/components/components/liveAnnouncer/LiveAnnouncerProvider';
import NotificationsProvider from '@proton/components/containers/notifications/Provider';
import type { MeetState } from '@proton/meet/store/rootReducer';
import { breakoutRoomsReducer } from '@proton/meet/store/slices/breakoutRoomsSlice';
import { addChatMessages, chatAndReactionsReducer, raiseHand } from '@proton/meet/store/slices/chatAndReactionsSlice';
import { currentMeetingReducer } from '@proton/meet/store/slices/currentMeeting';
import { deviceManagementReducer, showPermissionsModal } from '@proton/meet/store/slices/deviceManagementSlice';
import { PermissionsModalType } from '@proton/meet/store/slices/deviceManagementSlice/types';
import { meetingInfoModelReducer } from '@proton/meet/store/slices/meetingInfoModel';
import { meetingSnackbarsListener } from '@proton/meet/store/slices/meetingSnackbarsListener';
import { meetingSnackbarsReducer } from '@proton/meet/store/slices/meetingSnackbarsSlice';
import {
    mergeParticipantDecryptedNameMap,
    participantsReducer,
    setLocalParticipantIdentity,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { sortedParticipantsReducer } from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { screenShareStatusReducer, setParticipantScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';
import { settingsReducer } from '@proton/meet/store/slices/settings';
import {
    MeetingSideBars,
    PermissionPromptStatus,
    selectShowsPromptInPictureInPictureWindow,
    setNoDeviceDetected,
    setPermissionPromptStatus,
    setPictureInPictureWindowInUse,
    toggleSideBarState,
    uiStateReducer,
} from '@proton/meet/store/slices/uiStateSlice';
import { addWaitingParticipant, waitingRoomReducer } from '@proton/meet/store/slices/waitingRoomSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import type { MeetContextValues } from '../../contexts/MeetContext';
import { MeetContext } from '../../contexts/MeetContext';
import { PictureInPictureDocumentContext } from '../../contexts/PictureInPictureDocumentContext';
import { PictureInPictureWindow } from './PictureInPictureWindow';

// Modal renders <dialog> without `open` and shows it through the app's CSS, which happy-dom does not load,
// so happy-dom's default `display: none` for a <dialog> without `open` would hide it from role queries.
const showDialogs = (target: Document) => {
    const style = target.createElement('style');
    style.textContent = 'dialog { display: block; }';
    target.head.appendChild(style);
};

beforeAll(() => showDialogs(document));

const LOCAL_IDENTITY = 'local';
const REMOTE_IDENTITY = 'remote';

vi.mock('@livekit/components-react', () => ({
    useLocalParticipant: () => ({ isMicrophoneEnabled: true, isCameraEnabled: true }),
    useRoomContext: () => ({ localParticipant: { identity: LOCAL_IDENTITY } }),
}));

vi.mock('../../contexts/MediaManagementProvider/MediaManagementContext', () => ({
    useMediaManagementContext: () => ({ handleMicrophoneToggle: vi.fn(), handleCameraToggle: vi.fn() }),
}));

vi.mock('../../contexts/MeetCoreClientContext', () => ({
    useMeetCoreClient: () => ({}),
}));

const mockParticipants = vi.hoisted(() => ({ current: [] as { identity: string; isLocal: boolean }[] }));

vi.mock('../../contexts/ParticipantsProvider/SortedParticipantsProvider', () => ({
    useSortedParticipants: () => mockParticipants.current,
}));

vi.mock('./PictureInPictureTile', () => ({
    PictureInPictureTile: () => null,
}));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: () => false,
}));

vi.mock('../../hooks/screenShare/useScreenShareVideo', () => ({
    useScreenShareVideo: () => ({ current: null }),
}));

vi.mock('../Chat/Chat', () => ({
    Chat: ({ onClose }: { onClose: () => void }) => (
        <aside aria-label="Chat">
            <input aria-label="Message" autoFocus />
            <button type="button" onClick={onClose}>
                Close
            </button>
        </aside>
    ),
}));

const renderWindow = ({ windowDocument }: { windowDocument?: Document } = {}) => {
    const listenerMiddleware = createListenerMiddleware({
        extra: { unleashClient: { isEnabled: () => false } } as never,
    });
    const store = configureStore({
        reducer: {
            ...breakoutRoomsReducer,
            ...participantsReducer,
            ...sortedParticipantsReducer,
            ...screenShareStatusReducer,
            ...deviceManagementReducer,
            ...chatAndReactionsReducer,
            ...settingsReducer,
            ...waitingRoomReducer,
            ...meetingSnackbarsReducer,
            ...uiStateReducer,
            ...currentMeetingReducer,
            ...meetingInfoModelReducer,
        },
        middleware: (getDefaultMiddleware) =>
            getDefaultMiddleware({ serializableCheck: false }).prepend(listenerMiddleware.middleware),
    });
    meetingSnackbarsListener(listenerMiddleware.startListening as never);

    store.dispatch(setLocalParticipantIdentity(LOCAL_IDENTITY));
    store.dispatch(mergeParticipantDecryptedNameMap({ [LOCAL_IDENTITY]: 'Ada', [REMOTE_IDENTITY]: 'Lin Park' }));

    const meetContextValue: MeetContextValues = {
        handleLeave: vi.fn(),
        handleEndMeeting: vi.fn(),
        handleMeetingExpired: vi.fn(),
        startScreenShare: vi.fn(),
        stopScreenShare: vi.fn(),
        handleMeetingLockToggle: vi.fn(),
        assignHost: vi.fn(),
        getKeychainIndexInformation: vi.fn(),
        getDecryptionKey: vi.fn(),
        isConnectionLost: false,
        openPictureInPicture: vi.fn(),
    };

    const announcerDocument = windowDocument ?? document.implementation.createHTMLDocument('Picture-in-picture');

    render(
        <Provider context={ProtonStoreContext} store={store}>
            <NotificationsProvider>
                <MeetContext.Provider value={meetContextValue}>
                    <PictureInPictureDocumentContext.Provider value={windowDocument}>
                        <LiveAnnouncerProvider ownerDocument={announcerDocument}>
                            <PictureInPictureWindow />
                        </LiveAnnouncerProvider>
                    </PictureInPictureDocumentContext.Provider>
                </MeetContext.Provider>
            </NotificationsProvider>
        </Provider>
    );

    const receiveMessage = (message: string) => {
        const id = `message-${message}`;
        act(() => {
            store.dispatch(
                addChatMessages([{ type: 'message', id, identity: REMOTE_IDENTITY, timestamp: Date.now(), message }])
            );
        });
    };

    const getAnnouncements = (body: HTMLElement) =>
        Array.from(body.querySelectorAll('[aria-live]'), (region) => region.textContent).filter(Boolean);

    return {
        store,
        receiveMessage,
        getWindowAnnouncements: () => getAnnouncements(announcerDocument.body),
        getCallAnnouncements: () => getAnnouncements(document.body),
    };
};

// user-event's focus patch dispatches its focus events through the element's document's window, which a document
// from createHTMLDocument lacks, and happy-dom does not load iframes.
const createWindowDocument = () => {
    const windowDocument = document.implementation.createHTMLDocument('Picture-in-picture');
    Object.defineProperty(windowDocument, 'defaultView', { value: window });
    showDialogs(windowDocument);
    return windowDocument;
};

const waitForAnnouncements = () =>
    act(() => {
        vi.advanceTimersByTime(100);
    });

const openChatFromMoreOptions = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'More options' }));
    await userEvent.click(screen.getByRole('button', { name: 'Chat' }));
};

describe('PictureInPictureWindow', () => {
    afterEach(() => {
        vi.useRealTimers();
        mockParticipants.current = [];
    });

    it('opens the chat in place of the people, and returns focus to More options when it closes', async () => {
        renderWindow();

        await openChatFromMoreOptions();

        expect(screen.getByRole('complementary', { name: 'Chat' })).toBeInTheDocument();
        expect(screen.getByRole('textbox', { name: 'Message' })).toHaveFocus();

        await userEvent.click(screen.getByRole('button', { name: 'Close' }));

        expect(screen.queryByRole('complementary', { name: 'Chat' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'More options' })).toHaveFocus();
    });

    it('shows a new chat message while the chat is closed, and opens the chat from it', async () => {
        const { receiveMessage } = renderWindow();

        receiveMessage('Can you go back one slide?');

        expect(screen.getByText('Can you go back one slide?')).toBeInTheDocument();

        await userEvent.click(document.querySelector<HTMLButtonElement>('.meeting-snackbar-card > button')!);

        expect(screen.getByRole('complementary', { name: 'Chat' })).toBeInTheDocument();
        expect(screen.queryByText('Can you go back one slide?')).not.toBeInTheDocument();
    });

    it('shows a new chat message while the call tab has its own chat side bar open', () => {
        const { store, receiveMessage } = renderWindow();

        act(() => {
            store.dispatch(toggleSideBarState(MeetingSideBars.Chat));
        });
        receiveMessage('Can you go back one slide?');

        expect(screen.getByText('Can you go back one slide?')).toBeInTheDocument();
    });

    it('announces a new chat message in its own document, not in the call tab', () => {
        vi.useFakeTimers();
        const { receiveMessage, getWindowAnnouncements, getCallAnnouncements } = renderWindow();

        receiveMessage('Can you go back one slide?');
        waitForAnnouncements();

        expect(getWindowAnnouncements()).toEqual(['Lin Park says: Can you go back one slide?']);
        expect(getCallAnnouncements()).toEqual([]);
    });

    it('does not show chat alerts while the chat is open', async () => {
        const { receiveMessage } = renderWindow();

        await openChatFromMoreOptions();
        receiveMessage('Thanks, fixing it now.');

        expect(screen.queryByText('Thanks, fixing it now.')).not.toBeInTheDocument();
    });

    it('shows another participant raising their hand for a few seconds, but not your own hand, and announces it in its own document', () => {
        vi.useFakeTimers();
        const { store, getWindowAnnouncements } = renderWindow();

        act(() => {
            store.dispatch(raiseHand(LOCAL_IDENTITY));
        });
        expect(screen.queryByText(/raised their hand/)).not.toBeInTheDocument();

        act(() => {
            vi.advanceTimersByTime(1000);
            store.dispatch(raiseHand(REMOTE_IDENTITY));
        });
        expect(screen.getByText('Lin Park raised their hand')).toBeInTheDocument();
        waitForAnnouncements();
        expect(getWindowAnnouncements()).toContain('Lin Park raised their hand');

        act(() => {
            vi.advanceTimersByTime(5000);
        });
        expect(screen.queryByText('Lin Park raised their hand')).not.toBeInTheDocument();
    });

    it('announces a raised hand without showing its toast over the open chat', async () => {
        const { store, getWindowAnnouncements } = renderWindow();

        await openChatFromMoreOptions();
        vi.useFakeTimers();
        act(() => {
            store.dispatch(raiseHand(REMOTE_IDENTITY));
        });
        waitForAnnouncements();

        expect(screen.queryByText('Lin Park raised their hand')).not.toBeInTheDocument();
        expect(getWindowAnnouncements()).toEqual(['Lin Park raised their hand']);
    });

    it('shows the people waiting to the host, and View opens the waiting room in the call and focuses its window', async () => {
        const focusCall = vi.spyOn(window, 'focus').mockImplementation(() => {});
        const { store } = renderWindow();

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();

        act(() => {
            store.dispatch(
                addWaitingParticipant({ requestId: 'request', participantUid: 'guest', expiresAt: 0, receivedAt: 0 })
            );
        });

        expect(screen.getByRole('alert')).toHaveTextContent('1 person is waiting');

        await userEvent.click(screen.getByRole('button', { name: 'View' }));

        expect(store.getState().uiState.sideBarState[MeetingSideBars.Participants]).toBe(true);
        expect(focusCall).toHaveBeenCalledTimes(1);
    });

    it.each([
        {
            prompt: 'the camera permission request',
            name: 'Use your camera?',
            open: () => setPermissionPromptStatus(PermissionPromptStatus.CAMERA),
        },
        {
            prompt: 'the no device detected prompt',
            name: 'No camera detected',
            open: () => setNoDeviceDetected(PermissionPromptStatus.CAMERA),
        },
        {
            prompt: 'the blocked camera prompt',
            name: 'Camera is blocked',
            open: () => showPermissionsModal({ modal: PermissionsModalType.PERMISSIONS_BLOCKED_CAMERA_MODAL }),
        },
    ])(
        'shows $prompt opened while the window is in use inside it, takes focus, and gives it back on Escape',
        async ({ name, open }) => {
            const { store } = renderWindow();
            const moreOptions = screen.getByRole('button', { name: 'More options' });
            act(() => moreOptions.focus());

            act(() => {
                store.dispatch(setPictureInPictureWindowInUse(true));
                store.dispatch(open());
            });

            const prompt = screen.getByRole('dialog', { name });
            expect(prompt).toContainElement(document.activeElement as HTMLElement);

            await userEvent.keyboard('{Escape}');

            expect(screen.queryByRole('dialog', { name })).not.toBeInTheDocument();
            expect(moreOptions).toHaveFocus();
        }
    );

    it('leaves a prompt opened after the call tab was last used to the call tab', () => {
        const windowDocument = createWindowDocument();
        const { store } = renderWindow({ windowDocument });

        act(() => {
            windowDocument.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
            document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
            store.dispatch(setPermissionPromptStatus(PermissionPromptStatus.CAMERA));
        });

        expect(windowDocument.querySelector('dialog')).toBeNull();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('keeps a prompt opened after the window was used in it when another prompt opens after the call tab was used', () => {
        const windowDocument = createWindowDocument();
        const { store } = renderWindow({ windowDocument });

        act(() => {
            windowDocument.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
            store.dispatch(setNoDeviceDetected(PermissionPromptStatus.CAMERA));
        });
        act(() => {
            document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
            store.dispatch(setPermissionPromptStatus(PermissionPromptStatus.CAMERA));
        });

        expect(within(windowDocument.body).getByRole('dialog', { name: 'No camera detected' })).toBeInTheDocument();
        expect(within(windowDocument.body).queryByRole('dialog', { name: 'Use your camera?' })).toBeNull();
        expect(selectShowsPromptInPictureInPictureWindow(store.getState() as MeetState, 'permissionRequest')).toBe(
            false
        );
    });

    it('shows a prompt opened after a click alone in its document inside it', () => {
        const windowDocument = createWindowDocument();
        const { store } = renderWindow({ windowDocument });

        act(() => {
            windowDocument.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            store.dispatch(setPermissionPromptStatus(PermissionPromptStatus.CAMERA));
        });

        expect(within(windowDocument.body).getByRole('dialog', { name: 'Use your camera?' })).toBeInTheDocument();
    });

    it('shows someone else’s share', () => {
        const { store } = renderWindow();

        act(() => {
            store.dispatch(setParticipantScreenShare(REMOTE_IDENTITY));
        });

        expect(screen.getByRole('group', { name: 'Lin Park is presenting' })).toBeInTheDocument();
    });

    it('does not show your own share', () => {
        const { store } = renderWindow();

        act(() => {
            store.dispatch(setParticipantScreenShare(LOCAL_IDENTITY));
        });

        expect(screen.queryByRole('group', { name: /is presenting/ })).not.toBeInTheDocument();
    });

    it('shows as many people while you share as with no share, and fewer while someone else shares', () => {
        mockParticipants.current = [
            { identity: LOCAL_IDENTITY, isLocal: true },
            ...['b', 'c', 'd', 'e'].map((identity) => ({ identity, isLocal: false })),
        ];
        const { store } = renderWindow();

        expect(screen.getByText('2 more participants')).toBeInTheDocument();

        act(() => {
            store.dispatch(setParticipantScreenShare(LOCAL_IDENTITY));
        });
        expect(screen.getByText('2 more participants')).toBeInTheDocument();

        act(() => {
            store.dispatch(setParticipantScreenShare(REMOTE_IDENTITY));
        });
        expect(screen.getByText('3 more participants')).toBeInTheDocument();
    });

    it('is in use from a key press in its document until a pointer down in the call tab', () => {
        const windowDocument = createWindowDocument();
        const { store } = renderWindow({ windowDocument });
        const isInUse = () => store.getState().uiState.pictureInPictureWindow?.inUse;

        act(() => {
            windowDocument.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
        });
        expect(isInUse()).toBe(true);

        act(() => {
            document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        });
        expect(isInUse()).toBe(false);
    });
});
