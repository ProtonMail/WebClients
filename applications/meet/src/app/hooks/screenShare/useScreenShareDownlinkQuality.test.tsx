import { Provider } from 'react-redux';

import { useRoomContext } from '@livekit/components-react';
import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';
import { RoomEvent, Track, VideoQuality } from 'livekit-client';
import type { Mock } from 'vitest';

import { networkLoadReducer, setNetworkDownlinkDropCount } from '@proton/meet/store/slices/networkLoadSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { useScreenShareDownlinkQuality } from './useScreenShareDownlinkQuality';

vi.mock('@livekit/components-react', () => ({
    useRoomContext: vi.fn(),
}));

const createPublication = (source: Track.Source, kind = Track.Kind.Video) => ({
    source,
    kind,
    dimensions: { width: 1920, height: 1080 },
    setVideoQuality: vi.fn(),
    setVideoDimensions: vi.fn(),
});

const createRoom = (publications: ReturnType<typeof createPublication>[]) => {
    const handlers = new Map<string, (...args: unknown[]) => void>();
    return {
        remoteParticipants: new Map([['remote', { trackPublications: new Map(publications.map((p, i) => [i, p])) }]]),
        on: vi.fn((event: string, handler: (...args: unknown[]) => void) => handlers.set(event, handler)),
        off: vi.fn((event: string) => handlers.delete(event)),
        emit: (event: string, ...args: unknown[]) => handlers.get(event)?.(...args),
    };
};

const renderWithDownlinkDrops = (room: ReturnType<typeof createRoom>, downlinkDropCount: number) => {
    (useRoomContext as Mock).mockReturnValue(room);
    const store = configureStore({ reducer: { ...networkLoadReducer } });
    store.dispatch(setNetworkDownlinkDropCount(downlinkDropCount));

    const view = renderHook(() => useScreenShareDownlinkQuality(), {
        wrapper: ({ children }) => (
            <Provider context={ProtonStoreContext} store={store}>
                {children}
            </Provider>
        ),
    });
    return { ...view, store };
};

describe('useScreenShareDownlinkQuality', () => {
    it('leaves screen shares to adaptive stream while the downlink keeps its spotlight quality', () => {
        const screenShare = createPublication(Track.Source.ScreenShare);
        renderWithDownlinkDrops(createRoom([screenShare]), 1);

        expect(screenShare.setVideoQuality).not.toHaveBeenCalled();
        expect(screenShare.setVideoDimensions).not.toHaveBeenCalled();
    });

    it('holds screen shares at their low layer once a lossy downlink drops the spotlight quality', () => {
        const screenShare = createPublication(Track.Source.ScreenShare);
        const camera = createPublication(Track.Source.Camera);
        const screenShareAudio = createPublication(Track.Source.ScreenShareAudio, Track.Kind.Audio);
        renderWithDownlinkDrops(createRoom([screenShare, camera, screenShareAudio]), 2);

        expect(screenShare.setVideoQuality).toHaveBeenCalledWith(VideoQuality.LOW);
        expect(camera.setVideoQuality).not.toHaveBeenCalled();
        expect(screenShareAudio.setVideoQuality).not.toHaveBeenCalled();
    });

    it('holds a screen share subscribed during the drop at its low layer too', () => {
        const room = createRoom([]);
        renderWithDownlinkDrops(room, 2);
        const screenShare = createPublication(Track.Source.ScreenShare);

        room.emit(RoomEvent.TrackSubscribed, {}, screenShare);

        expect(screenShare.setVideoQuality).toHaveBeenCalledWith(VideoQuality.LOW);
    });

    it('hands screen shares back to adaptive stream at full size once the drop reverts', () => {
        const screenShare = createPublication(Track.Source.ScreenShare);
        const room = createRoom([screenShare]);
        const { store } = renderWithDownlinkDrops(room, 2);

        act(() => {
            store.dispatch(setNetworkDownlinkDropCount(1));
        });

        expect(screenShare.setVideoDimensions).toHaveBeenCalledWith({ width: 1920, height: 1080 });
        expect(room.off).toHaveBeenCalledWith(RoomEvent.TrackSubscribed, expect.any(Function));
    });
});
