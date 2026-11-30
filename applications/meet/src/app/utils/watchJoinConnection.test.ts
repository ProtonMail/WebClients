import { ConnectionState, Room, RoomEvent } from 'livekit-client';

import { watchJoinConnection } from './watchJoinConnection';

describe('watchJoinConnection', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('reports an online join that has not reached the signal server yet', () => {
        const watch = watchJoinConnection(new Room());

        expect(watch.read()).toEqual({ wentOffline: false, signalConnected: false });

        watch.stop();
    });

    it('reports a join during which the browser went offline, even once it is back online', () => {
        const watch = watchJoinConnection(new Room());

        window.dispatchEvent(new Event('offline'));

        expect(watch.read().wentOffline).toBe(true);

        watch.stop();
    });

    it('reports a join that fails while the browser is offline', () => {
        vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
        const watch = watchJoinConnection(new Room());

        expect(watch.read().wentOffline).toBe(true);

        watch.stop();
    });

    it('reports a join whose signal connected on the current attempt', () => {
        const room = new Room();
        const watch = watchJoinConnection(room);

        room.emit(RoomEvent.ConnectionStateChanged, ConnectionState.Connecting);
        room.emit(RoomEvent.SignalConnected);

        expect(watch.read().signalConnected).toBe(true);

        watch.stop();
    });

    it('reports only the signal of the latest connection attempt of the same room', () => {
        const room = new Room();
        const watch = watchJoinConnection(room);

        room.emit(RoomEvent.ConnectionStateChanged, ConnectionState.Connecting);
        room.emit(RoomEvent.SignalConnected);
        room.emit(RoomEvent.ConnectionStateChanged, ConnectionState.Connecting);

        expect(watch.read().signalConnected).toBe(false);

        room.emit(RoomEvent.SignalConnected);

        expect(watch.read().signalConnected).toBe(true);

        watch.stop();
    });

    it('ignores what happens after it stopped', () => {
        const room = new Room();
        const watch = watchJoinConnection(room);

        watch.stop();
        window.dispatchEvent(new Event('offline'));
        room.emit(RoomEvent.SignalConnected);

        expect(watch.read()).toEqual({ wentOffline: false, signalConnected: false });
    });
});
