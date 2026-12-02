import { type MutableRefObject, useEffect, useRef, useState } from 'react';
import { useHistory } from 'react-router-dom';

import { useRoomContext } from '@livekit/components-react';
import { RejoinReasonInfo } from '@proton-meet/proton-meet-core';
import { ConnectionState, DisconnectReason, RoomEvent } from 'livekit-client';
import type { RemoteParticipant } from 'livekit-client';

import { useApi } from '@proton/app-context/useApi';
import { requestMeetingInfo } from '@proton/meet/api/meetSrpRequests';
import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetDispatch, useMeetStore } from '@proton/meet/store/hooks';
import { resetChatAndReactions } from '@proton/meet/store/slices/chatAndReactionsSlice';
import { setIsReconnecting, setJoinedRoom } from '@proton/meet/store/slices/connectionSlice';
import { setMeetingEndedReason } from '@proton/meet/store/slices/meetAppStateSlice';
import {
    selectIsGuestAdmin,
    selectIsLocalParticipantAdminOrHost,
    selectIsLocalParticipantHost,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { resetUiState } from '@proton/meet/store/slices/uiStateSlice';
import { selectSubscriptionStatus } from '@proton/meet/store/slices/userSlice';
import { MeetingEndedReasons, UpsellModalTypes } from '@proton/meet/types/types';
import { SECOND } from '@proton/shared/lib/constants';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import { ApiError, serializeApiErrorData } from '@proton/shared/lib/fetch/ApiError';
import { useFlag } from '@proton/unleash/useFlag';

import { useMeetCoreClient } from '../../contexts/MeetCoreClientContext';
import { MeetingErrorKind, classifyMeetingError } from '../../utils/classifyMeetingError';
import { MEETING_ENDING_DISCONNECT_REASONS } from '../../utils/connectionErrors';
import { isExpectedApiFailure } from '../../utils/isExpectedApiFailure';
import { isValidMessageString } from '../../utils/isValidMessageString';
import { useStableCallback } from '../useStableCallback';
import { useShowMeetingEnded } from './useShowMeetingEnded';

// Topic livekit-ops publishes the deletion reason on, right before deleting the room
export const ROOM_DELETED_TOPIC = 'room_deleted';
const MAX_MEETING_ENDED_REASON_LENGTH = 256;

// LiveKit's reconnect loop can stall without ever giving up (e.g. a signal attempt blocked on a hung
// validate request), leaving the meeting frozen. Past this timeout we stop waiting and rejoin ourselves.
export const LIVEKIT_RECONNECT_STALL_TIMEOUT_MS = 60 * SECOND;

const isLiveKitReconnecting = (state: ConnectionState | null) =>
    state === ConnectionState.Reconnecting || state === ConnectionState.SignalReconnecting;

// LiveKit gives no reason (undefined) when it gives up reconnecting
const shouldRejoinAfterDisconnect = (
    reason: DisconnectReason | undefined,
    isHandleStalledLiveKitReconnectEnabled: boolean
) =>
    reason === DisconnectReason.STATE_MISMATCH ||
    (isHandleStalledLiveKitReconnectEnabled &&
        reason !== DisconnectReason.CLIENT_INITIATED &&
        !MEETING_ENDING_DISCONNECT_REASONS.has(reason));

export const getMeetingExpiredHostModalType = ({
    isPaidUser,
    isSubUser,
}: {
    isPaidUser: boolean;
    isSubUser: boolean;
}) => (isPaidUser || isSubUser ? UpsellModalTypes.MeetingExpiredHostPaid : UpsellModalTypes.MeetingExpiredHostFree);

const getRejoinReason = (reason: DisconnectReason | undefined) =>
    reason === DisconnectReason.STATE_MISMATCH
        ? RejoinReasonInfo.LivekitStateMismatch
        : RejoinReasonInfo.WebsocketDisconnected;

interface UseRoomEventHandlersParams {
    joinedRoom: boolean;
    disallowHealthCheck: () => void;
    cleanupMlsState: () => void;
    stopPiP: () => Promise<void>;
    joinedRoomLoggedRef: MutableRefObject<boolean>;
    instantMeetingRef: MutableRefObject<boolean>;
    mlsSetupDone: MutableRefObject<boolean>;
    isReconnectingRef: MutableRefObject<boolean>;
    isExpiringRef: MutableRefObject<boolean>;
    meetingLinkRef: MutableRefObject<string | null>;
    meetingLinkNameRef: MutableRefObject<string>;
    triggerFullReconnectionRef: MutableRefObject<(reason: RejoinReasonInfo) => void>;
    cancelReconnection: () => void;
    reportMeetError: ReportMeetError;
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
    isReconnectingRef,
    isExpiringRef,
    meetingLinkRef,
    meetingLinkNameRef,
    triggerFullReconnectionRef,
    cancelReconnection,
    reportMeetError,
}: UseRoomEventHandlersParams): UseRoomEventHandlersResult => {
    const room = useRoomContext();
    const dispatch = useMeetDispatch();
    const store = useMeetStore();
    const history = useHistory();
    const meetCoreClient = useMeetCoreClient();
    const api = useApi();
    const { showMeetingEnded } = useShowMeetingEnded(meetingLinkRef);
    const isHandleStalledLiveKitReconnectEnabled = useFlag('MeetHandleStalledLiveKitReconnect');
    const meetUpsellEnabled = useFlag('MeetUpsell');

    const [liveKitConnectionState, setLiveKitConnectionState] = useState<ConnectionState | null>(null);

    const meetingEndedReasonRef = useRef<string | null>(null);
    const reconnectStallTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const clearReconnectStallTimeout = () => {
        if (reconnectStallTimeoutRef.current) {
            clearTimeout(reconnectStallTimeoutRef.current);
            reconnectStallTimeoutRef.current = null;
        }
    };

    const handleReconnectStalled = useStableCallback(() => {
        reconnectStallTimeoutRef.current = null;

        // The timer is cleared whenever LiveKit leaves the reconnecting states, so LiveKit is still reconnecting here.
        if (isReconnectingRef.current) {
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

        // LiveKit flips between Reconnecting and SignalReconnecting within one recovery, so only
        // leaving both states ends the timeout.
        if (isLiveKitReconnecting(state)) {
            if (isHandleStalledLiveKitReconnectEnabled && !reconnectStallTimeoutRef.current) {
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
        if (shouldRejoinAfterDisconnect(reason, isHandleStalledLiveKitReconnectEnabled)) {
            disallowHealthCheck();
            dispatch(setIsReconnecting(true));
            dispatch(setJoinedRoom(false));
            setLiveKitConnectionState(null);
            joinedRoomLoggedRef.current = false;
            if (!isHandleStalledLiveKitReconnectEnabled) {
                cleanupMlsState();
            }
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
        if (!isReconnectingRef.current) {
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
            if (isExpiringRef.current) {
                history.push('/dashboard');
            } else {
                const state = store.getState();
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
            isExpiringRef.current = false;
        } else if (reason === DisconnectReason.PARTICIPANT_REMOVED) {
            showMeetingEnded(UpsellModalTypes.RemovedFromMeeting);
        } else if (reason !== undefined && reason !== DisconnectReason.CLIENT_INITIATED) {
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

        meetingEndedReasonRef.current = null;
        dispatch(setMeetingEndedReason(null));

        room.on(RoomEvent.ConnectionStateChanged, handleConnectionStateChanged);
        room.on(RoomEvent.DataReceived, handleDataReceived);
        room.on(RoomEvent.Disconnected, handleDisconnected);
        room.on(RoomEvent.Reconnected, endMeetingIfGoneAfterReconnect);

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
        handleConnectionStateChanged,
        handleDataReceived,
        handleDisconnected,
        endMeetingIfGoneAfterReconnect,
    ]);

    return { liveKitConnectionState };
};
