import { ConnectionState, DisconnectReason } from 'livekit-client';

import type { AccessTokenTarget } from '@proton/meet/api/meetSrpRequests';
import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';
import { fetchBreakoutSessionThunk, selectBreakoutSession } from '@proton/meet/store/slices/breakoutRoomsSlice';
import type { MeetStore } from '@proton/meet/store/store';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import { MeetingErrorKind, classifyMeetingError } from '../utils/classifyMeetingError';
import { isRetryableJoinError } from './rejoinAttempts';

export const BREAKOUT_ROOM_LEAVING_REASONS: ReadonlySet<DisconnectReason | undefined> = new Set([
    DisconnectReason.ROOM_DELETED,
    DisconnectReason.PARTICIPANT_REMOVED,
]);

// A missing meeting shows the Meeting ended modal instead of a notification
const MEETING_NOT_FOUND_CODES = [API_CUSTOM_ERROR_CODES.NOT_FOUND];

const BREAKOUT_ROOM_REFUSAL_CODES = [
    API_CUSTOM_ERROR_CODES.PERMISSION_DENIED,
    API_CUSTOM_ERROR_CODES.INVALID_REQUIREMENT,
    API_CUSTOM_ERROR_CODES.NOT_ALLOWED,
];

// Slim-API deletes the rows of a participant removed from the meeting, so it refuses their ReturnToMain token with this
// code, while a participant only moved out of their breakout room gets one
const REMOVED_FROM_MEETING_CODE = API_CUSTOM_ERROR_CODES.PERMISSION_DENIED;

export const getSilencedAccessTokenErrors = (roomName: string | null, afterRemoval = false) => {
    if (roomName !== null) {
        return [...MEETING_NOT_FOUND_CODES, ...BREAKOUT_ROOM_REFUSAL_CODES];
    }
    return afterRemoval ? [...MEETING_NOT_FOUND_CODES, REMOVED_FROM_MEETING_CODE] : MEETING_NOT_FOUND_CODES;
};

export const isRemovedFromMeeting = (afterRemoval: boolean, error: unknown) =>
    afterRemoval && getApiError(error).code === REMOVED_FROM_MEETING_CODE;

export const getAccessTokenTarget = (
    roomName: string | null,
    isAwayFromMainRoom: boolean
): AccessTokenTarget | undefined => {
    if (roomName !== null) {
        return { breakoutRoomName: roomName };
    }
    return isAwayFromMainRoom ? { returnToMain: true } : undefined;
};

// Slim-API moves a participant to another breakout room by removing them from their room before it saves the new one,
// so only the session read after the removal tells a move from being sent back to the main room. The read goes through
// the store, so the breakout rooms controller follows the move instead of acting on the session from before it.
export const fetchBreakoutRoomMovedTo = async (
    store: MeetStore,
    {
        meetingLinkName,
        decryptionKey,
        reportMeetError,
    }: { meetingLinkName: string; decryptionKey: CryptoKey | null; reportMeetError: ReportMeetError },
    removedFromRoomName: string | null
): Promise<string | null> => {
    if (!decryptionKey) {
        return null;
    }
    try {
        await store.dispatch(fetchBreakoutSessionThunk({ meetingLinkName, decryptionKey, reportMeetError }));
    } catch {
        return null;
    }
    const roomName = selectBreakoutSession(store.getState())?.myRoomName ?? null;
    return roomName === removedFromRoomName ? null : roomName;
};

export const canStayAfterBreakoutRoomRefusal = (error: unknown, roomState: ConnectionState) =>
    !isRetryableJoinError(error) &&
    classifyMeetingError(error) !== MeetingErrorKind.MeetingGone &&
    roomState !== ConnectionState.Disconnected;
