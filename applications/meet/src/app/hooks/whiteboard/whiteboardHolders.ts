import type { Room } from 'livekit-client';

export const WHITEBOARD_ATTRIBUTE = 'whiteboard';
// Clients of the JSON envelope publish 'holder': addressing them would send packets they cannot read.
export const WHITEBOARD_HOLDER_VALUE = 'holder-v2';

export const getRemoteWhiteboardHolders = (room: Room) =>
    Array.from(room.remoteParticipants.values())
        .filter((participant) => participant.attributes[WHITEBOARD_ATTRIBUTE] === WHITEBOARD_HOLDER_VALUE)
        .map((participant) => participant.identity);
