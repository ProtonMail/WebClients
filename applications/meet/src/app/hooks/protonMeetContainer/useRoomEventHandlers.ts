import { type MutableRefObject, useEffect, useRef, useState } from 'react';
import { useHistory } from 'react-router-dom';

import { useRoomContext } from '@livekit/components-react';
import { RejoinReasonInfo } from '@proton-meet/proton-meet-core';
import { type ConnectionState, DisconnectReason, RoomEvent } from 'livekit-client';
import type { RemoteParticipant } from 'livekit-client';

import { useApi } from '@proton/app-context/useApi';
import { requestMeetingInfo } from '@proton/meet/api/meetSrpRequests';
import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetDispatch, useMeetStore } from '@proton/meet/store/hooks';
import { breakoutRoomLeft, selectCurrentBreakoutRoomName } from '@proton/meet/store/slices/breakoutRoomsSlice';
import { resetChatAndReactions } from '@proton/meet/store/slices/chatAndReactionsSlice';
import { setIsReconnecting, setJoinedRoom } from '@proton/meet/store/slices/connectionSlice';
import {
    selectIsHostEndingAtTimeLimit,
    setIsHostEndingAtTimeLimit,
    setMeetingEndedReason,
} from '@proton/meet/store/slices/meetAppStateSlice';
import {
    selectIsGuestAdmin,
    selectIsLocalParticipantAdminOrHost,
    selectIsLocalParticipantHost,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { resetUiState } from '@proton/meet/store/slices/uiStateSlice';
import { selectSubscriptionStatus } from '@proton/meet/store/slices/userSlice';
import type { ConnectionPath } from '@proton/meet/telemetry/events';
import { MeetingEndedReasons, UpsellModalTypes } from '@proton/meet/types/types';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import { ApiError, serializeApiErrorData } from '@proton/shared/lib/fetch/ApiError';
import { useFlag } from '@proton/unleash/useFlag';

import { useMeetCoreClient } from '../../contexts/MeetCoreClientContext';
import {
    LIVEKIT_RECONNECT_STALL_TIMEOUT_MS,
    getRejoinReason,
    isLiveKitReconnecting,
    shouldRejoinAfterDisconnect,
} from '../../meetingConnection/MeetingConnection';
import { BREAKOUT_ROOM_LEAVING_REASONS } from '../../meetingConnection/breakoutRoomConnection';
import type { SwitchRoom } from '../../meetingConnection/types';
import { getMeetingExpiredHostModalType } from '../../meetingConnection/useConnectionReactions';
import { sendMeetingLeft } from '../../telemetry/meetingLeft';
import { MeetingErrorKind, classifyMeetingError } from '../../utils/classifyMeetingError';
import { MEETING_ENDING_DISCONNECT_REASONS } from '../../utils/connectionErrors';
import { isExpectedApiFailure } from '../../utils/isExpectedApiFailure';
import { isValidMessageString } from '../../utils/isValidMessageString';
import { useStableCallback } from '../useStableCallback';
import { useShowMeetingEnded } from './useShowMeetingEnded';

// Topic livekit-ops publishes the deletion reason on, right before deleting the room
export const ROOM_DELETED_TOPIC = 'room_deleted';
const MAX_MEETING_ENDED_REASON_LENGTH = 256;

interface UseRoomEventHandlersParams {
    joinedRoom: boolean;
    disallowHealthCheck: () => void;
    cleanupMlsState: () => void;
    stopPiP: () => Promise<void>;
    joinedRoomLoggedRef: MutableRefObject<boolean>;
    instantMeetingRef: MutableRefObject<boolean>;
    mlsSetupDone: MutableRefObject<boolean>;
    isReconnecting: () => boolean;
    isSwitchingRoomRef: MutableRefObject<boolean>;
    switchRoom: SwitchRoom;
    meetingLinkRef: MutableRefObject<string | null>;
    meetingLinkNameRef: MutableRefObject<string>;
    triggerFullReconnectionRef: MutableRefObject<(reason: RejoinReasonInfo) => void>;
    cancelReconnection: () => void;
    reportMeetError: ReportMeetError;
    connectionPath: ConnectionPath;
}

export interface UseRoomEventHandlersResult {
    liveKitConnectionState: ConnectionState | null;
}

export const useRoomEventHandlers = ({
    joinedRoom,
    disallowHealthCheck,
    cleanupMlsState,
    stopPiP,
    joinedRoomLoggedRef,
    instantMeetingRef,
    mlsSetupDone,
    isReconnecting,
    isSwitchingRoomRef,
    switchRoom,
    meetingLinkRef,
    meetingLinkNameRef,
    triggerFullReconnectionRef,
    cancelReconnection,
    reportMeetError,
    connectionPath,
}: UseRoomEventHandlersParams): UseRoomEventHandlersResult => {
    const room = useRoomContext();
    const dispatch = useMeetDispatch();
    const store = useMeetStore();
    const history = useHistory();
    const meetCoreClient = useMeetCoreClient();
    const api = useApi();
    const { showMeetingEnded } = useShowMeetingEnded(meetingLinkRef);
    const meetUpsellEnabled = useFlag('MeetUpsell');

    const [liveKitConnectionState, setLiveKitConnectionState] = useState<ConnectionState | null>(null);

    const meetingEndedReasonRef = useRef<string | null>(null);
    const reconnectStallTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const clearMeetingEndedReason = useStableCallback(() => {
        meetingEndedReasonRef.current = null;
        dispatch(setMeetingEndedReason(null));
    });

    const clearReconnectStallTimeout = () => {
        if (reconnectStallTimeoutRef.current) {
            clearTimeout(reconnectStallTimeoutRef.current);
            reconnectStallTimeoutRef.current = null;
        }
    };

    const handleReconnectStalled = useStableCallback(() => {
        reconnectStallTimeoutRef.current = null;

        // The timer is cleared whenever LiveKit leaves the reconnecting states, so LiveKit is still reconnecting here.
        if (isReconnecting()) {
            return;
        }

        reportMeetError('LiveKit reconnection stalled, triggering full reconnection', {
            level: 'warning',
            context: { timeoutMs: LIVEKIT_RECONNECT_STALL_TIMEOUT_MS },
        });
        triggerFullReconnectionRef.current(RejoinReasonInfo.LivekitConnectionTimeout);
    });

    const handleConnectionStateChanged = useStableCallback((state: ConnectionState) => {
        setLiveKitConnectionState(state);

        // TODO MEET-1554: remove with the MeetConnectionOwner flag
        if (connectionPath === 'class') {
            return;
        }

        if (isLiveKitReconnecting(state)) {
            if (!reconnectStallTimeoutRef.current) {
                reconnectStallTimeoutRef.current = setTimeout(
                    handleReconnectStalled,
                    LIVEKIT_RECONNECT_STALL_TIMEOUT_MS
                );
            }
        } else {
            clearReconnectStallTimeout();
        }
    });

    const handleDataReceived = useStableCallback(
        (payload: Uint8Array<ArrayBuffer>, participant?: RemoteParticipant, _kind?: unknown, topic?: string) => {
            // Ignore participants publishing on the same topic to avoid impersonation
            if (topic !== ROOM_DELETED_TOPIC || participant) {
                return;
            }

            const reason = new TextDecoder().decode(payload).trim();
            if (!reason || reason.length > MAX_MEETING_ENDED_REASON_LENGTH || !isValidMessageString(reason)) {
                return;
            }

            meetingEndedReasonRef.current = reason;
            dispatch(
                setMeetingEndedReason({
                    reason,
                    isLocalParticipantHost: selectIsLocalParticipantHost(store.getState()),
                })
            );
        }
    );

    const handleDisconnected = useStableCallback((reason?: DisconnectReason) => {
        if (isSwitchingRoomRef.current) {
            return;
        }

        const breakoutRoomName = selectCurrentBreakoutRoomName(store.getState());
        if (breakoutRoomName !== null && BREAKOUT_ROOM_LEAVING_REASONS.has(reason)) {
            clearMeetingEndedReason();
            // Started before breakoutRoomLeft, whose dispatch would otherwise let the breakout controller start its own
            // return first, without the removal handling
            void switchRoom(null, { afterRemoval: reason === DisconnectReason.PARTICIPANT_REMOVED });
            dispatch(breakoutRoomLeft(breakoutRoomName));
            return;
        }

        if (shouldRejoinAfterDisconnect(reason)) {
            disallowHealthCheck();
            dispatch(setIsReconnecting(true));
            dispatch(setJoinedRoom(false));
            setLiveKitConnectionState(null);
            joinedRoomLoggedRef.current = false;
            dispatch(resetChatAndReactions());
            dispatch(resetUiState());
            if (reason !== DisconnectReason.STATE_MISMATCH) {
                reportMeetError('Room disconnected unexpectedly, rejoining', {
                    level: 'warning',
                    context: { reason: reason === undefined ? 'none' : DisconnectReason[reason] },
                });
            }
            triggerFullReconnectionRef.current(getRejoinReason(reason));
            return;
        }

        if (MEETING_ENDING_DISCONNECT_REASONS.has(reason)) {
            cancelReconnection();
        }

        instantMeetingRef.current = false;
        mlsSetupDone.current = false;
        disallowHealthCheck();

        dispatch(setJoinedRoom(false));
        setLiveKitConnectionState(null);

        joinedRoomLoggedRef.current = false;
        // Skip leaveMeeting when performFullReconnection is active, it will await it properly.
        if (!isReconnecting()) {
            void meetCoreClient.leaveMeeting();
        }
        void stopPiP();

        cleanupMlsState();

        dispatch(resetChatAndReactions());
        dispatch(resetUiState());

        if (reason !== DisconnectReason.CLIENT_INITIATED) {
            meetingLinkNameRef.current = '';
        }

        if (reason === DisconnectReason.ROOM_DELETED) {
            sendMeetingLeft('meeting_ended');
            const state = store.getState();
            if (selectIsHostEndingAtTimeLimit(state)) {
                history.push('/dashboard');
            } else {
                const isHostAtTimeLimit =
                    meetUpsellEnabled &&
                    meetingEndedReasonRef.current === MeetingEndedReasons.TimeLimitExceeded &&
                    (selectIsLocalParticipantAdminOrHost(state) || selectIsGuestAdmin(state));

                showMeetingEnded(
                    isHostAtTimeLimit
                        ? getMeetingExpiredHostModalType(selectSubscriptionStatus(state))
                        : UpsellModalTypes.MeetingEnded
                );
            }
            dispatch(setIsHostEndingAtTimeLimit(false));
        } else if (reason === DisconnectReason.PARTICIPANT_REMOVED) {
            sendMeetingLeft('removed');
            showMeetingEnded(UpsellModalTypes.RemovedFromMeeting);
        } else if (reason === DisconnectReason.DUPLICATE_IDENTITY || reason === DisconnectReason.ROOM_CLOSED) {
            sendMeetingLeft(reason === DisconnectReason.DUPLICATE_IDENTITY ? 'joined_elsewhere' : 'meeting_ended');
            reportMeetError('Room disconnected unexpectedly', { context: { error: DisconnectReason[reason] } });
        }
    });

    const endMeetingIfGoneAfterReconnect = useStableCallback(async () => {
        const meetingLinkName = meetingLinkNameRef.current;
        try {
            await requestMeetingInfo(api, meetingLinkName, [API_CUSTOM_ERROR_CODES.NOT_FOUND]);
        } catch (error) {
            const isStillInMeeting = meetingLinkNameRef.current === meetingLinkName;
            if (classifyMeetingError(error) === MeetingErrorKind.MeetingGone && isStillInMeeting) {
                room.off(RoomEvent.Disconnected, handleDisconnected);
                void room.disconnect();
                handleDisconnected(DisconnectReason.ROOM_DELETED);
            } else if (!isExpectedApiFailure(error)) {
                reportMeetError('Meeting check after reconnect failed', {
                    level: 'warning',
                    context: { error: error instanceof ApiError ? serializeApiErrorData(error) : error },
                });
            }
        }
    });

    useEffect(() => {
        if (!joinedRoom) {
            return;
        }

        clearMeetingEndedReason();

        room.on(RoomEvent.ConnectionStateChanged, handleConnectionStateChanged);
        room.on(RoomEvent.DataReceived, handleDataReceived);
        // TODO MEET-1554: remove with the MeetConnectionOwner flag
        if (connectionPath === 'legacy') {
            room.on(RoomEvent.Disconnected, handleDisconnected);
            room.on(RoomEvent.Reconnected, endMeetingIfGoneAfterReconnect);
        }

        return () => {
            clearReconnectStallTimeout();
            room.off(RoomEvent.ConnectionStateChanged, handleConnectionStateChanged);
            room.off(RoomEvent.DataReceived, handleDataReceived);
            room.off(RoomEvent.Disconnected, handleDisconnected);
            room.off(RoomEvent.Reconnected, endMeetingIfGoneAfterReconnect);
        };
    }, [
        joinedRoom,
        room,
        dispatch,
        connectionPath,
        clearMeetingEndedReason,
        handleConnectionStateChanged,
        handleDataReceived,
        handleDisconnected,
        endMeetingIfGoneAfterReconnect,
    ]);

    return { liveKitConnectionState };
};
