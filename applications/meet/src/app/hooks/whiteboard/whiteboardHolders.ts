import type { Room } from 'livekit-client';

export const WHITEBOARD_ATTRIBUTE = 'whiteboard';
export const WHITEBOARD_HOLDER_VALUE = 'holder';

export const getRemoteWhiteboardHolders = (room: Room) =>
    Array.from(room.remoteParticipants.values())
        .filter((participant) => !!participant.attributes[WHITEBOARD_ATTRIBUTE])
        .map((participant) => participant.identity);
