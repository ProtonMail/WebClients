import { renderHook } from '@testing-library/react';
import type { Mock } from 'vitest';

import { isSafari } from '@proton/shared/lib/helpers/browser';
import { useFlag } from '@proton/unleash/useFlag';

import { useCameraTrackSubscriptionManager } from '../contexts/CameraTrackSubscriptionCacheProvider/CameraTrackSubscriptionManagerProvider';
import { useMeetCoreClient } from '../contexts/MeetCoreClientContext';
import { createMeetCoreClientMock } from '../wasm/__mocks__/MeetCoreClient.mock';
import { usePageVisibilityHandler } from './usePageVisibilityHandler';

vi.mock('@proton/shared/lib/helpers/browser', () => ({
    isSafari: vi.fn(),
}));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: vi.fn(),
}));

const reportMeetError = vi.fn();

vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({
    useMeetErrorReporting: () => ({ reportMeetError }),
}));

vi.mock('../contexts/CameraTrackSubscriptionCacheProvider/CameraTrackSubscriptionManagerProvider', () => ({
    useCameraTrackSubscriptionManager: vi.fn(),
}));

vi.mock('../contexts/MeetCoreClientContext', () => ({
    useMeetCoreClient: vi.fn(),
}));

const isSafariMock = isSafari as Mock;
const useFlagMock = useFlag as Mock;
const useCameraTrackSubscriptionManagerMock = useCameraTrackSubscriptionManager as Mock;
const useMeetCoreClientMock = useMeetCoreClient as Mock;

const setVisibility = (state: 'hidden' | 'visible') => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
    document.dispatchEvent(new Event('visibilitychange'));
};

const setPictureInPictureElement = (value: Element | null) => {
    Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value });
};

const appendVideo = () => document.body.appendChild(document.createElement('video'));

const openPictureInPicture = (video = appendVideo()) => {
    setPictureInPictureElement(video);
    video.dispatchEvent(new Event('enterpictureinpicture', { bubbles: true }));
    return video;
};

const closePictureInPicture = (video: HTMLVideoElement) => {
    setPictureInPictureElement(null);
    video.dispatchEvent(new Event('leavepictureinpicture', { bubbles: true }));
};

const stubDocumentPictureInPicture = () => {
    const documentPictureInPicture = Object.assign(new EventTarget(), { window: null as Window | null });
    window.documentPictureInPicture = documentPictureInPicture as DocumentPictureInPicture;
    return documentPictureInPicture;
};

const openDocumentPictureInPicture = (documentPictureInPicture: ReturnType<typeof stubDocumentPictureInPicture>) => {
    const pictureInPictureWindow = new EventTarget() as Window;
    documentPictureInPicture.window = pictureInPictureWindow;
    documentPictureInPicture.dispatchEvent(Object.assign(new Event('enter'), { window: pictureInPictureWindow }));
};

const closeDocumentPictureInPicture = (documentPictureInPicture: ReturnType<typeof stubDocumentPictureInPicture>) => {
    const pictureInPictureWindow = documentPictureInPicture.window;
    documentPictureInPicture.window = null;
    pictureInPictureWindow?.dispatchEvent(new Event('pagehide'));
};

type HandlerEvent = 'visibilitychange' | 'enterpictureinpicture' | 'leavepictureinpicture';

type VideoState = 'paused' | 'resumed';

type Transition = [
    visibility: 'visible' | 'hidden',
    pictureInPicture: 'open' | 'closed',
    event: HandlerEvent,
    endVideoState: VideoState,
];

const transitions: Transition[] = [
    ['visible', 'closed', 'visibilitychange', 'paused'],
    ['visible', 'closed', 'enterpictureinpicture', 'resumed'],
    ['visible', 'open', 'visibilitychange', 'resumed'],
    ['visible', 'open', 'leavepictureinpicture', 'resumed'],
    ['hidden', 'closed', 'visibilitychange', 'resumed'],
    ['hidden', 'closed', 'enterpictureinpicture', 'resumed'],
    ['hidden', 'open', 'visibilitychange', 'resumed'],
    ['hidden', 'open', 'leavepictureinpicture', 'paused'],
];

type DocumentPictureInPictureHandlerEvent = 'enter' | 'pagehide';

type DocumentPictureInPictureTransition = [
    visibility: 'visible' | 'hidden',
    documentPictureInPicture: 'open' | 'closed',
    event: DocumentPictureInPictureHandlerEvent,
    endVideoState: VideoState,
];

const documentPictureInPictureTransitions: DocumentPictureInPictureTransition[] = [
    ['visible', 'closed', 'enter', 'resumed'],
    ['visible', 'open', 'pagehide', 'resumed'],
    ['hidden', 'closed', 'enter', 'resumed'],
    ['hidden', 'open', 'pagehide', 'paused'],
];

describe('usePageVisibilityHandler', () => {
    let meetCoreClient: ReturnType<typeof createMeetCoreClientMock>;
    const videoStates: VideoState[] = [];
    const unsubscribeAllVideos = vi.fn();
    const resubscribeAllVideos = vi.fn();

    const expectNoWebsocketSettingsChanged = () => {
        expect(meetCoreClient.setWebsocketPingInterval).not.toHaveBeenCalled();
        expect(meetCoreClient.setWebsocketPongTimeout).not.toHaveBeenCalled();
        expect(meetCoreClient.setWebsocketMaxPingFailures).not.toHaveBeenCalled();
    };

    const renderHandler = () => renderHook(() => usePageVisibilityHandler({ joinedRoom: true }));

    beforeEach(() => {
        vi.useFakeTimers();
        meetCoreClient = createMeetCoreClientMock();
        videoStates.length = 0;
        unsubscribeAllVideos.mockReset().mockImplementation(async () => {
            videoStates.push('paused');
        });
        resubscribeAllVideos.mockReset().mockImplementation(async () => {
            videoStates.push('resumed');
        });
        reportMeetError.mockReset();
        useMeetCoreClientMock.mockReturnValue(meetCoreClient);
        useCameraTrackSubscriptionManagerMock.mockReturnValue({ unsubscribeAllVideos, resubscribeAllVideos });
        isSafariMock.mockReturnValue(false);
        useFlagMock.mockImplementation((name: string) => name === 'MeetCpuOptimizations');
        Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
        setPictureInPictureElement(null);
        document.body.replaceChildren();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('does not touch websocket settings outside Safari', async () => {
        renderHandler();

        setVisibility('hidden');
        await vi.advanceTimersByTimeAsync(0);
        setVisibility('visible');
        await vi.advanceTimersByTimeAsync(0);

        expectNoWebsocketSettingsChanged();
    });

    it('sets and resets websocket settings in Safari', async () => {
        isSafariMock.mockReturnValue(true);
        useFlagMock.mockReturnValue(false);
        renderHandler();

        setVisibility('hidden');
        await vi.advanceTimersByTimeAsync(0);

        expect(meetCoreClient.setWebsocketPingInterval).toHaveBeenCalledWith(60n);
        expect(meetCoreClient.setWebsocketPongTimeout).toHaveBeenCalledWith(60n);
        expect(meetCoreClient.setWebsocketMaxPingFailures).toHaveBeenCalledWith(3);

        setVisibility('visible');
        await vi.advanceTimersByTimeAsync(0);

        expect(meetCoreClient.setWebsocketPingInterval).toHaveBeenLastCalledWith(null);
        expect(meetCoreClient.setWebsocketPongTimeout).toHaveBeenLastCalledWith(null);
        expect(meetCoreClient.setWebsocketMaxPingFailures).toHaveBeenLastCalledWith(null);
    });

    it('unsubscribes videos after the debounce when hidden and resubscribes when visible outside Safari', async () => {
        renderHandler();

        setVisibility('hidden');
        await vi.advanceTimersByTimeAsync(499);
        expect(unsubscribeAllVideos).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(unsubscribeAllVideos).toHaveBeenCalledTimes(1);

        setVisibility('visible');
        await vi.advanceTimersByTimeAsync(500);
        expect(resubscribeAllVideos).toHaveBeenCalledTimes(1);
    });

    it('does nothing outside Safari when the flag is off', async () => {
        useFlagMock.mockReturnValue(false);
        renderHandler();

        setVisibility('hidden');
        await vi.advanceTimersByTimeAsync(1000);
        setVisibility('visible');
        await vi.advanceTimersByTimeAsync(1000);

        expectNoWebsocketSettingsChanged();
        expect(unsubscribeAllVideos).not.toHaveBeenCalled();
        expect(resubscribeAllVideos).not.toHaveBeenCalled();
    });

    it('resubscribes paused videos 500 ms after a Picture-in-Picture window opens over a hidden page', async () => {
        renderHandler();

        setVisibility('hidden');
        await vi.advanceTimersByTimeAsync(500);
        expect(unsubscribeAllVideos).toHaveBeenCalledTimes(1);

        openPictureInPicture();
        await vi.advanceTimersByTimeAsync(499);
        expect(resubscribeAllVideos).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);

        expect(resubscribeAllVideos).toHaveBeenCalledTimes(1);
        expect(unsubscribeAllVideos).toHaveBeenCalledTimes(1);
    });

    it('resubscribes videos when the page becomes visible and its Picture-in-Picture window closes right after', async () => {
        renderHandler();

        setVisibility('hidden');
        await vi.advanceTimersByTimeAsync(500);
        const video = openPictureInPicture();
        await vi.advanceTimersByTimeAsync(500);
        unsubscribeAllVideos.mockClear();
        resubscribeAllVideos.mockClear();

        setVisibility('visible');
        await vi.advanceTimersByTimeAsync(5);
        closePictureInPicture(video);
        await vi.advanceTimersByTimeAsync(500);

        expect(resubscribeAllVideos).toHaveBeenCalledTimes(1);
        expect(unsubscribeAllVideos).not.toHaveBeenCalled();
    });

    it('unsubscribes videos 500 ms after a Picture-in-Picture window closes while the page stays hidden', async () => {
        renderHandler();
        const video = openPictureInPicture();

        setVisibility('hidden');
        await vi.advanceTimersByTimeAsync(1000);
        expect(unsubscribeAllVideos).not.toHaveBeenCalled();

        closePictureInPicture(video);
        await vi.advanceTimersByTimeAsync(499);
        expect(unsubscribeAllVideos).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);

        expect(unsubscribeAllVideos).toHaveBeenCalledTimes(1);
    });

    it.each(transitions)(
        '%s page with Picture-in-Picture %s, on %s: videos end %s 500 ms later',
        async (visibility, pictureInPicture, event, endVideoState) => {
            renderHandler();
            const video = appendVideo();
            if (pictureInPicture === 'open') {
                openPictureInPicture(video);
            }
            if (visibility === 'hidden') {
                setVisibility('hidden');
            }
            await vi.advanceTimersByTimeAsync(500);
            videoStates.length = 0;

            const fireEvent = {
                visibilitychange: () => setVisibility(visibility === 'visible' ? 'hidden' : 'visible'),
                enterpictureinpicture: () => openPictureInPicture(video),
                leavepictureinpicture: () => closePictureInPicture(video),
            } satisfies Record<HandlerEvent, () => void>;
            fireEvent[event]();
            await vi.advanceTimersByTimeAsync(500);

            expect(videoStates.at(-1)).toBe(endVideoState);
        }
    );

    describe('with Document Picture-in-Picture', () => {
        let documentPictureInPicture: ReturnType<typeof stubDocumentPictureInPicture>;

        beforeEach(() => {
            documentPictureInPicture = stubDocumentPictureInPicture();
        });

        afterEach(() => {
            delete window.documentPictureInPicture;
        });

        it.each(documentPictureInPictureTransitions)(
            '%s page with Document Picture-in-Picture %s, on %s: videos end %s 500 ms later',
            async (visibility, pictureInPicture, event, endVideoState) => {
                renderHandler();
                if (pictureInPicture === 'open') {
                    openDocumentPictureInPicture(documentPictureInPicture);
                }
                if (visibility === 'hidden') {
                    setVisibility('hidden');
                }
                await vi.advanceTimersByTimeAsync(500);
                videoStates.length = 0;

                const fireEvent = {
                    enter: () => openDocumentPictureInPicture(documentPictureInPicture),
                    pagehide: () => closeDocumentPictureInPicture(documentPictureInPicture),
                } satisfies Record<DocumentPictureInPictureHandlerEvent, () => void>;
                fireEvent[event]();
                await vi.advanceTimersByTimeAsync(500);

                expect(videoStates.at(-1)).toBe(endVideoState);
            }
        );

        it('stops watching the Document Picture-in-Picture window once unmounted', async () => {
            const { unmount } = renderHandler();
            openDocumentPictureInPicture(documentPictureInPicture);
            setVisibility('hidden');
            await vi.advanceTimersByTimeAsync(500);
            unmount();
            videoStates.length = 0;

            closeDocumentPictureInPicture(documentPictureInPicture);
            await vi.advanceTimersByTimeAsync(500);

            expect(videoStates).toEqual([]);
        });
    });
});
