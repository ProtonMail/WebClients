import type { Room } from 'livekit-client';

import { WHITEBOARD_ATTRIBUTE, WHITEBOARD_HOLDER_VALUE } from '../../hooks/whiteboard/whiteboardHolders';
import type { WhiteboardSession } from '../../hooks/whiteboard/whiteboardSession';
import { endWhiteboardSession, setWhiteboardSession } from '../../hooks/whiteboard/whiteboardSession';
import { getLeaveMeetingAction, getWhiteboardDeletions } from './leaveMeetingAction';

const regularParticipant = {
    totalParticipantCount: 3,
    isLocalParticipantHost: false,
    isLocalParticipantAdmin: false,
    hasAnotherAdmin: false,
    hostIsPresent: true,
    isLocalScreenShare: false,
};

describe('getLeaveMeetingAction', () => {
    it('confirms the leave of the last person in the meeting, host or not', () => {
        expect(
            getLeaveMeetingAction({ ...regularParticipant, totalParticipantCount: 1, isLocalParticipantHost: true })
        ).toBe('confirmLeave');
    });

    it('lets the only host choose between leaving and ending the meeting', () => {
        expect(getLeaveMeetingAction({ ...regularParticipant, isLocalParticipantHost: true })).toBe('chooseLeaveOrEnd');
    });

    it('lets the only admin choose between leaving and ending the meeting while the host is away', () => {
        expect(
            getLeaveMeetingAction({ ...regularParticipant, isLocalParticipantAdmin: true, hostIsPresent: false })
        ).toBe('chooseLeaveOrEnd');
    });

    it('confirms the leave of a host when another admin stays', () => {
        expect(
            getLeaveMeetingAction({ ...regularParticipant, isLocalParticipantHost: true, hasAnotherAdmin: true })
        ).toBe('confirmLeave');
    });

    it('confirms the leave of an admin while the host is present', () => {
        expect(getLeaveMeetingAction({ ...regularParticipant, isLocalParticipantAdmin: true })).toBe('confirmLeave');
    });

    it('warns a participant who leaves while sharing their screen', () => {
        expect(getLeaveMeetingAction({ ...regularParticipant, isLocalScreenShare: true })).toBe(
            'confirmLeaveWhileSharing'
        );
    });

    it('lets the only host who shares their screen choose between leaving and ending the meeting', () => {
        expect(
            getLeaveMeetingAction({ ...regularParticipant, isLocalParticipantHost: true, isLocalScreenShare: true })
        ).toBe('chooseLeaveOrEnd');
    });
});

describe('getWhiteboardDeletions', () => {
    const roomWith = (remoteHolder: boolean) =>
        ({
            remoteParticipants: new Map([
                [
                    'remote',
                    {
                        identity: 'remote',
                        attributes: remoteHolder ? { [WHITEBOARD_ATTRIBUTE]: WHITEBOARD_HOLDER_VALUE } : {},
                    },
                ],
            ]),
        }) as unknown as Room;

    const holdWhiteboard = (elements: { id: string; isDeleted: boolean }[]) =>
        setWhiteboardSession({
            sync: { getElements: () => elements },
            dispose: () => {},
        } as unknown as WhiteboardSession);

    afterEach(() => endWhiteboardSession());

    it('deletes nothing without a whiteboard', () => {
        expect(getWhiteboardDeletions(roomWith(false), 2)).toEqual({ whenEnding: false, whenLeaving: null });
    });

    it('deletes nothing when every shape was erased', () => {
        holdWhiteboard([{ id: 'erased', isDeleted: true }]);

        expect(getWhiteboardDeletions(roomWith(false), 2)).toEqual({ whenEnding: false, whenLeaving: null });
    });

    it('deletes the whiteboard when the meeting ends, but not when leaving while someone else holds it', () => {
        holdWhiteboard([{ id: 'shape', isDeleted: false }]);

        expect(getWhiteboardDeletions(roomWith(true), 2)).toEqual({ whenEnding: true, whenLeaving: null });
    });

    it('deletes the whiteboard when the last participant holding it leaves', () => {
        holdWhiteboard([{ id: 'shape', isDeleted: false }]);

        expect(getWhiteboardDeletions(roomWith(false), 2)).toEqual({
            whenEnding: true,
            whenLeaving: 'lastWithWhiteboard',
        });
    });

    it('deletes the whiteboard when the last person in the meeting leaves', () => {
        holdWhiteboard([{ id: 'shape', isDeleted: false }]);

        expect(getWhiteboardDeletions({ remoteParticipants: new Map() } as unknown as Room, 1)).toEqual({
            whenEnding: true,
            whenLeaving: 'lastInMeeting',
        });
    });
});
