import { ConnectionError, ConnectionErrorReason, DisconnectReason } from 'livekit-client';

const PEER_CONNECTION_FAILED_MESSAGE = 'could not establish pc connection';
const PEER_CONNECTION_WAIT_CANCELLED_MESSAGE = 'room connection has been cancelled';

export const MEETING_ENDING_DISCONNECT_REASONS: ReadonlySet<DisconnectReason | undefined> = new Set([
    DisconnectReason.ROOM_DELETED,
    DisconnectReason.PARTICIPANT_REMOVED,
    // Rejoining would kick the user's other session, which would rejoin and kick this one
    DisconnectReason.DUPLICATE_IDENTITY,
    DisconnectReason.ROOM_CLOSED,
]);

export const isConnectionTimeoutError = (error: any): boolean => {
    const msg = error?.message || '';
    return msg.includes('Connection timeout after');
};

// Thrown post-signaling when the PeerConnection fails to reach `connected` (ICE FAILED).
export const isPeerConnectionFailure = (error: any): boolean => {
    const msg = error?.message || '';
    return msg.includes(PEER_CONNECTION_FAILED_MESSAGE);
};

// LiveKit cancels the peer connection wait when the server closes the signal connection during it, which races its own peer connection timeout.
export const isPeerConnectionWaitCancelled = (error: unknown): error is ConnectionError =>
    error instanceof ConnectionError &&
    error.reason === ConnectionErrorReason.Cancelled &&
    error.message.includes(PEER_CONNECTION_WAIT_CANCELLED_MESSAGE);
