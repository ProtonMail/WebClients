import { ConnectionState, type Room, RoomEvent } from 'livekit-client';

import type { JoinConnectionState } from './classifyMeetingError';

export interface JoinConnectionWatch {
    read: () => JoinConnectionState;
    stop: () => void;
}

export const watchJoinConnection = (room: Room): JoinConnectionWatch => {
    let offlineEventSeen = false;
    let signalConnected = false;

    const handleOffline = () => {
        offlineEventSeen = true;
    };
    const handleConnectionStateChanged = (state: ConnectionState) => {
        if (state === ConnectionState.Connecting) {
            signalConnected = false;
        }
    };
    const handleSignalConnected = () => {
        signalConnected = true;
    };

    window.addEventListener('offline', handleOffline);
    room.on(RoomEvent.ConnectionStateChanged, handleConnectionStateChanged);
    room.on(RoomEvent.SignalConnected, handleSignalConnected);

    return {
        read: () => ({ wentOffline: offlineEventSeen || !navigator.onLine, signalConnected }),
        stop: () => {
            window.removeEventListener('offline', handleOffline);
            room.off(RoomEvent.ConnectionStateChanged, handleConnectionStateChanged);
            room.off(RoomEvent.SignalConnected, handleSignalConnected);
        },
    };
};
