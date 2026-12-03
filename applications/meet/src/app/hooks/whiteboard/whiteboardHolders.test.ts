import type { Room } from 'livekit-client';

import { WHITEBOARD_ATTRIBUTE, WHITEBOARD_HOLDER_VALUE, getRemoteWhiteboardHolders } from './whiteboardHolders';

const roomWith = (attributesByIdentity: Record<string, Record<string, string>>) =>
    ({
        remoteParticipants: new Map(
            Object.entries(attributesByIdentity).map(([identity, attributes]) => [identity, { identity, attributes }])
        ),
    }) as unknown as Room;

describe('getRemoteWhiteboardHolders', () => {
    it('lists only the participants holding the board in the current envelope format', () => {
        const room = roomWith({
            current: { [WHITEBOARD_ATTRIBUTE]: WHITEBOARD_HOLDER_VALUE },
            previousRelease: { [WHITEBOARD_ATTRIBUTE]: 'holder' },
            closed: { [WHITEBOARD_ATTRIBUTE]: '' },
            never: {},
        });

        expect(getRemoteWhiteboardHolders(room)).toEqual(['current']);
    });
});
