import { Provider } from 'react-redux';

import { useRoomContext } from '@livekit/components-react';
import { configureStore } from '@reduxjs/toolkit';
import { renderHook } from '@testing-library/react';
import { RoomEvent, Track } from 'livekit-client';
import { EventEmitter } from 'node:events';
import type { Mock } from 'vitest';

import {
    deviceManagementReducer,
    setUserCameraIntent,
    setUserMicrophoneIntent,
} from '@proton/meet/store/slices/deviceManagementSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { useHostMuteAnnouncements } from './useHostMuteAnnouncements';

vi.mock('@livekit/components-react', () => ({ useRoomContext: vi.fn() }));
vi.mock('@proton/components/components/liveAnnouncer/useAnnounce', () => ({ useAnnounce: () => vi.fn() }));
vi.mock('@proton/meet/telemetry/meetTelemetry', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    sendMeetActionsEvent: vi.fn(),
}));

const MICROPHONE_SID = 'microphone-sid';
const CAMERA_SID = 'camera-sid';

const createRoom = () =>
    Object.assign(new EventEmitter(), {
        engine: new EventEmitter(),
        localParticipant: {
            trackPublications: new Map([
                [MICROPHONE_SID, { source: Track.Source.Microphone }],
                [CAMERA_SID, { source: Track.Source.Camera }],
            ]),
        },
    });

const renderWithDevicesWanted = (wanted: { camera: boolean; microphone: boolean }) => {
    const room = createRoom();
    (useRoomContext as unknown as Mock).mockReturnValue(room);
    const store = configureStore({ reducer: deviceManagementReducer });
    store.dispatch(setUserCameraIntent(wanted.camera));
    store.dispatch(setUserMicrophoneIntent(wanted.microphone));

    renderHook(() => useHostMuteAnnouncements(), {
        wrapper: ({ children }) => (
            <Provider context={ProtonStoreContext} store={store}>
                {children}
            </Provider>
        ),
    });

    const devicesWanted = () => ({
        camera: store.getState().deviceManagement.userCameraIntent,
        microphone: store.getState().deviceManagement.userMicrophoneIntent,
    });

    return { room, devicesWanted };
};

describe('useHostMuteAnnouncements', () => {
    it('a host muting the microphone turns off the microphone the user wants, and only that', () => {
        const { room, devicesWanted } = renderWithDevicesWanted({ camera: true, microphone: true });

        room.engine.emit('remoteMute', MICROPHONE_SID, true);

        expect(devicesWanted()).toEqual({ camera: true, microphone: false });
    });

    it('a host turning off the camera turns off the camera the user wants, and only that', () => {
        const { room, devicesWanted } = renderWithDevicesWanted({ camera: true, microphone: true });

        room.engine.emit('remoteMute', CAMERA_SID, true);

        expect(devicesWanted()).toEqual({ camera: false, microphone: true });
    });

    it('a host unmuting leaves the devices the user wants off', () => {
        const { room, devicesWanted } = renderWithDevicesWanted({ camera: false, microphone: false });

        room.engine.emit('remoteMute', MICROPHONE_SID, false);
        room.engine.emit('remoteMute', CAMERA_SID, false);

        expect(devicesWanted()).toEqual({ camera: false, microphone: false });
    });

    it.each([
        { change: 'LiveKit restarts the connection', event: RoomEvent.Reconnected },
        { change: 'the room connects again after a disconnect', event: RoomEvent.Connected },
    ])('a host mute after $change turns off the microphone the user wants', ({ event }) => {
        const { room, devicesWanted } = renderWithDevicesWanted({ camera: true, microphone: true });

        room.engine = new EventEmitter();
        room.emit(event);
        room.engine.emit('remoteMute', MICROPHONE_SID, true);

        expect(devicesWanted()).toEqual({ camera: true, microphone: false });
    });
});
