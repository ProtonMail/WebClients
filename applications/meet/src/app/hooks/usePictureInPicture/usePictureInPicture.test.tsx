import type { ReactNode } from 'react';
import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, cleanup, renderHook } from '@testing-library/react';

import { chatAndReactionsReducer } from '@proton/meet/store/slices/chatAndReactionsSlice';
import { deviceManagementReducer } from '@proton/meet/store/slices/deviceManagementSlice';
import { participantsReducer } from '@proton/meet/store/slices/participants/participantsSlice';
import {
    type AutomaticPictureInPicture,
    initialState,
    setAutomaticPictureInPicture,
    settingsReducer,
} from '@proton/meet/store/slices/settings';
import { TelemetryMeetActionsEvents, sendMeetActionsEvent } from '@proton/meet/telemetry/meetTelemetry';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { PiPSessionManager } from './PiPSessionManager';
import { usePictureInPicture } from './usePictureInPicture';

const room = vi.hoisted(() => {
    const shares = {
        local: undefined as MediaTrackSettings | undefined,
        isRemoteSharing: false,
    };

    return {
        shares,
        localParticipant: {
            identity: 'local',
            get isScreenShareEnabled() {
                return shares.local !== undefined;
            },
            getTrackPublication: () => {
                const settings = shares.local;

                return settings && { track: { mediaStreamTrack: { getSettings: () => settings } } };
            },
        },
        remoteParticipants: new Map([
            [
                'remote',
                {
                    get isScreenShareEnabled() {
                        return shares.isRemoteSharing;
                    },
                },
            ],
        ]),
        on: () => {},
        off: () => {},
    };
});

vi.mock('@livekit/components-react', () => ({
    useRoomContext: () => room,
    useTracks: () => [],
}));

const browser = vi.hoisted(() => ({ isChromiumBased: false }));

vi.mock('@proton/shared/lib/helpers/browser', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    isChromiumBased: () => browser.isChromiumBased,
}));

vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: vi.fn() }),
}));

vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({
    useMeetErrorReporting: () => ({ reportMeetError: vi.fn() }),
}));

vi.mock('@proton/meet/telemetry/meetTelemetry', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    sendMeetActionsEvent: vi.fn(),
}));

const flags = vi.hoisted(() => ({ enabled: new Set<string>() }));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: (name: string) => flags.enabled.has(name),
}));

vi.mock('../../contexts/MediaManagementProvider/MediaManagementContext', () => ({
    useMediaManagementContext: () => ({
        toggleVideo: vi.fn(),
        toggleAudio: vi.fn(),
        isVideoEnabled: false,
        isAudioEnabled: false,
    }),
}));

vi.mock('../../contexts/CameraTrackSubscriptionCacheProvider/CameraTrackSubscriptionManagerProvider', () => ({
    useCameraTrackSubscriptionManager: () => ({ register: vi.fn(), removeForcePin: vi.fn() }),
}));

vi.mock('../../contexts/ParticipantsProvider/SortedParticipantsProvider', () => ({
    useSortedParticipants: () => [],
}));

const createPictureInPictureWindow = () => ({
    document: document.implementation.createHTMLDocument(''),
    addEventListener: vi.fn(),
    close: vi.fn(),
    focus: vi.fn(),
});

const stubDocumentPictureInPicture = (pictureInPictureWindow: ReturnType<typeof createPictureInPictureWindow>) => {
    const documentPictureInPicture = {
        window: null as typeof pictureInPictureWindow | null,
        requestWindow: vi.fn(async () => {
            documentPictureInPicture.window = pictureInPictureWindow;
            return pictureInPictureWindow;
        }),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    };

    window.documentPictureInPicture = documentPictureInPicture as unknown as DocumentPictureInPicture;

    return documentPictureInPicture;
};

const stubTabSwitch = () => {
    const actionHandlers = new Map<string, () => Promise<void>>();

    Object.defineProperty(navigator, 'mediaSession', {
        configurable: true,
        value: {
            setActionHandler: (action: string, handler: (() => Promise<void>) | null) => {
                if (handler) {
                    actionHandlers.set(action, handler);
                } else {
                    actionHandlers.delete(action);
                }
            },
        },
    });

    return () => act(() => actionHandlers.get('enterpictureinpicture')?.());
};

const renderPictureInPicture = (
    automaticPictureInPicture: AutomaticPictureInPicture = initialState.automaticPictureInPicture
) => {
    const store = configureStore({
        reducer: {
            ...chatAndReactionsReducer,
            ...deviceManagementReducer,
            ...participantsReducer,
            ...settingsReducer,
        },
    });
    store.dispatch(setAutomaticPictureInPicture(automaticPictureInPicture));

    return renderHook(() => usePictureInPicture({ isDisconnected: false }), {
        wrapper: ({ children }: { children: ReactNode }) => (
            <Provider context={ProtonStoreContext} store={store}>
                {children}
            </Provider>
        ),
    });
};

describe('usePictureInPicture with Document picture-in-picture', () => {
    beforeEach(() => {
        flags.enabled.add('MeetDocumentPictureInPicture');
    });

    afterEach(() => {
        cleanup();
        delete window.documentPictureInPicture;
        delete (HTMLVideoElement.prototype as Partial<HTMLVideoElement>).requestPictureInPicture;
        Reflect.deleteProperty(navigator, 'mediaSession');
        room.shares.local = undefined;
        room.shares.isRemoteSharing = false;
        browser.isChromiumBased = false;
        flags.enabled.clear();
        vi.restoreAllMocks();
        vi.clearAllMocks();
    });

    it('opens the canvas picture-in-picture instead of a window when the MeetDocumentPictureInPicture flag is off', async () => {
        flags.enabled.clear();
        const documentPictureInPicture = stubDocumentPictureInPicture(createPictureInPictureWindow());
        vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
        const requestPictureInPicture = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', {
            configurable: true,
            value: requestPictureInPicture,
        });
        const { result } = renderPictureInPicture();

        await act(() => result.current.startPiP('more_menu'));

        expect(documentPictureInPicture.requestWindow).not.toHaveBeenCalled();
        expect(requestPictureInPicture).toHaveBeenCalled();
        expect(result.current.pipContainer).toBeNull();
    });

    it('stops the canvas picture-in-picture when the screen share ends', async () => {
        flags.enabled.clear();
        vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
        Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', {
            configurable: true,
            value: vi.fn().mockResolvedValue(undefined),
        });
        // jsdom's video has no real stream to stop.
        vi.spyOn(PiPSessionManager.prototype, 'destroy').mockResolvedValue();
        const { result } = renderPictureInPicture();

        await act(() => result.current.startPiP('more_menu'));
        expect(result.current.isPipActive).toBe(true);
        await act(async () => {
            result.current.onScreenShareEnded();
        });

        expect(result.current.isPipActive).toBe(false);
        expect(sendMeetActionsEvent).toHaveBeenCalledWith(TelemetryMeetActionsEvents.picture_in_picture_toggled, {
            state: 'off',
            trigger: 'screen_share_end',
        });
    });

    it('opens the canvas picture-in-picture on a tab switch while someone else shares when the MeetDocumentPictureInPicture flag is off', async () => {
        flags.enabled.clear();
        browser.isChromiumBased = true;
        room.shares.isRemoteSharing = true;
        const switchTab = stubTabSwitch();
        vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
        const requestPictureInPicture = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', {
            configurable: true,
            value: requestPictureInPicture,
        });
        renderPictureInPicture('screenShare');

        await switchTab();

        expect(requestPictureInPicture).toHaveBeenCalled();
    });

    describe('opening the window by itself', () => {
        beforeEach(() => {
            browser.isChromiumBased = true;
        });

        it.each([
            { displaySurface: 'window', opens: true },
            { displaySurface: 'monitor', opens: true },
            { displaySurface: undefined, opens: true },
            { displaySurface: 'browser', opens: false },
        ])(
            'opens: $opens when you start sharing a $displaySurface surface with the screen share setting',
            async ({ displaySurface, opens }) => {
                const documentPictureInPicture = stubDocumentPictureInPicture(createPictureInPictureWindow());
                room.shares.local = { displaySurface };
                const { result } = renderPictureInPicture('screenShare');

                await act(() => result.current.startPiP('screen_share_start'));

                expect(documentPictureInPicture.requestWindow).toHaveBeenCalledTimes(opens ? 1 : 0);
            }
        );

        it('stays closed on a tab switch while only someone else shares with the screen share setting', async () => {
            const documentPictureInPicture = stubDocumentPictureInPicture(createPictureInPictureWindow());
            const switchTab = stubTabSwitch();
            room.shares.isRemoteSharing = true;
            renderPictureInPicture('screenShare');

            await switchTab();

            expect(documentPictureInPicture.requestWindow).not.toHaveBeenCalled();
        });

        it('opens on a tab switch while you share a window with the screen share setting', async () => {
            const documentPictureInPicture = stubDocumentPictureInPicture(createPictureInPictureWindow());
            const switchTab = stubTabSwitch();
            room.shares.local = { displaySurface: 'window' };
            renderPictureInPicture('screenShare');

            await switchTab();

            expect(documentPictureInPicture.requestWindow).toHaveBeenCalled();
            expect(sendMeetActionsEvent).toHaveBeenCalledWith(TelemetryMeetActionsEvents.picture_in_picture_toggled, {
                state: 'on',
                trigger: 'browser_media_control',
            });
        });

        it.each(['tabSwitch', 'always'] as const)(
            'opens on a tab switch while nobody shares with the %s setting',
            async (automaticPictureInPicture) => {
                const documentPictureInPicture = stubDocumentPictureInPicture(createPictureInPictureWindow());
                const switchTab = stubTabSwitch();
                renderPictureInPicture(automaticPictureInPicture);

                await switchTab();

                expect(documentPictureInPicture.requestWindow).toHaveBeenCalled();
            }
        );

        it.each(['tabSwitch', 'always'] as const)(
            'opens on a tab switch after you start sharing a tab with the %s setting',
            async (automaticPictureInPicture) => {
                const documentPictureInPicture = stubDocumentPictureInPicture(createPictureInPictureWindow());
                const switchTab = stubTabSwitch();
                room.shares.local = { displaySurface: 'browser' };
                const { result } = renderPictureInPicture(automaticPictureInPicture);

                act(() => result.current.preparePictureInPicture());
                await act(() => result.current.startPiP('screen_share_start'));
                expect(documentPictureInPicture.requestWindow).not.toHaveBeenCalled();
                await switchTab();

                expect(documentPictureInPicture.requestWindow).toHaveBeenCalled();
            }
        );

        it('never opens with the never setting', async () => {
            const documentPictureInPicture = stubDocumentPictureInPicture(createPictureInPictureWindow());
            const switchTab = stubTabSwitch();
            room.shares.local = { displaySurface: 'window' };
            const { result } = renderPictureInPicture('never');

            await switchTab();
            await act(() => result.current.startPiP('screen_share_start'));

            expect(documentPictureInPicture.requestWindow).not.toHaveBeenCalled();
        });
    });

    it('opens the window from the More options at the design size', async () => {
        const pictureInPictureWindow = createPictureInPictureWindow();
        const documentPictureInPicture = stubDocumentPictureInPicture(pictureInPictureWindow);
        const { result } = renderPictureInPicture();

        await act(() => result.current.startPiP('more_menu'));

        expect(documentPictureInPicture.requestWindow).toHaveBeenCalledWith({ width: 306, height: 571 });
        expect(result.current.pipContainer).toBe(pictureInPictureWindow.document.body);
        expect(pictureInPictureWindow.document.title).toBe('Proton Meet');
        expect(sendMeetActionsEvent).toHaveBeenCalledWith(TelemetryMeetActionsEvents.picture_in_picture_toggled, {
            state: 'on',
            trigger: 'more_menu',
        });
    });

    it('keeps the window open when the screen share ends', async () => {
        const pictureInPictureWindow = createPictureInPictureWindow();
        stubDocumentPictureInPicture(pictureInPictureWindow);
        const { result } = renderPictureInPicture();

        await act(() => result.current.startPiP('more_menu'));
        await act(async () => {
            void result.current.onScreenShareEnded();
        });

        expect(pictureInPictureWindow.close).not.toHaveBeenCalled();
        expect(result.current.pipContainer).toBe(pictureInPictureWindow.document.body);
    });

    it('keeps the window open when a share that started before the window opened ends', async () => {
        const pictureInPictureWindow = createPictureInPictureWindow();
        stubDocumentPictureInPicture(pictureInPictureWindow);
        const { result } = renderPictureInPicture();
        // The share track's `ended` listener keeps the callback it got when the share started.
        const onShareTrackEnded = result.current.onScreenShareEnded;

        await act(() => result.current.startPiP('more_menu'));
        await act(async () => {
            onShareTrackEnded();
        });

        expect(pictureInPictureWindow.close).not.toHaveBeenCalled();
        expect(result.current.pipContainer).toBe(pictureInPictureWindow.document.body);
    });

    it('keeps the window open when the screen share ends after the MeetDocumentPictureInPicture flag turns off', async () => {
        const pictureInPictureWindow = createPictureInPictureWindow();
        stubDocumentPictureInPicture(pictureInPictureWindow);
        const { result, rerender } = renderPictureInPicture();

        await act(() => result.current.startPiP('more_menu'));
        flags.enabled.clear();
        rerender();
        await act(async () => {
            void result.current.onScreenShareEnded();
        });

        expect(pictureInPictureWindow.close).not.toHaveBeenCalled();
        expect(result.current.pipContainer).toBe(pictureInPictureWindow.document.body);
    });

    it('closes the window when the meeting stops picture-in-picture after the MeetDocumentPictureInPicture flag turns off', async () => {
        const pictureInPictureWindow = createPictureInPictureWindow();
        stubDocumentPictureInPicture(pictureInPictureWindow);
        const { result, rerender } = renderPictureInPicture();

        await act(() => result.current.startPiP('more_menu'));
        flags.enabled.clear();
        rerender();
        await act(() => result.current.stopPiP());

        expect(pictureInPictureWindow.close).toHaveBeenCalled();
        expect(result.current.pipContainer).toBeNull();
    });

    it('closes the window when the meeting stops picture-in-picture', async () => {
        const pictureInPictureWindow = createPictureInPictureWindow();
        stubDocumentPictureInPicture(pictureInPictureWindow);
        const { result } = renderPictureInPicture();

        await act(() => result.current.startPiP('more_menu'));
        await act(() => result.current.stopPiP());

        expect(pictureInPictureWindow.close).toHaveBeenCalled();
        expect(result.current.pipContainer).toBeNull();
    });
});
