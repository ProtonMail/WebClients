import { useCallback, useEffect, useRef, useState } from 'react';
import { useHistory, useLocation } from 'react-router-dom';

import { useRoomContext } from '@livekit/components-react';
import { RejoinReasonInfo } from '@proton-meet/proton-meet-core';
import { Track } from 'livekit-client';

import useBeforeUnload from '@proton/components/hooks/useBeforeUnload';
import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetDispatch, useMeetSelector, useMeetStore } from '@proton/meet/store/hooks';
import { resetMeetingState } from '@proton/meet/store/resetMeetingState';
import {
    selectIsConnectionLost,
    selectIsInMeeting,
    selectIsReconnecting,
    selectJoinedRoom,
    selectPrejoinParticipantCount,
    selectReconnectionFailed,
    setReconnectionFailed,
} from '@proton/meet/store/slices/connectionSlice';
import { selectMeetingLinkName, selectMeetingPassword } from '@proton/meet/store/slices/currentMeeting';
import {
    selectIsHostEndingAtTimeLimit,
    setIsHostEndingAtTimeLimit,
    setMeetingEndedReason,
} from '@proton/meet/store/slices/meetAppStateSlice';
import {
    selectHasAnotherAdmin,
    selectIsGuestAdmin,
    selectIsLocalParticipantAdminOrHost,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { toggleMeetingLockThunk } from '@proton/meet/store/slices/settings';
import {
    PopUpControls,
    selectJoinError,
    setJoinError,
    setPopupStateValue,
} from '@proton/meet/store/slices/uiStateSlice';
import { selectIsGuest, selectSubscriptionStatus, selectUserId } from '@proton/meet/store/slices/userSlice';
import { toToggleState } from '@proton/meet/telemetry/dimensions';
import { TelemetryMeetActionsEvents, sendMeetActionsEvent } from '@proton/meet/telemetry/meetTelemetry';
import { MeetingEndedReasons } from '@proton/meet/types/types';
import { isFirefox } from '@proton/shared/lib/helpers/browser';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { useFlag } from '@proton/unleash/useFlag';
import noop from '@proton/utils/noop';

import { ConnectionLostModal } from '../../components/ConnectionLostModal/ConnectionLostModal';
import { JoinErrorModal } from '../../components/JoinErrorModal/JoinErrorModal';
import { PiPPreviewVideo } from '../../components/PiPPreviewVideo/PiPPreviewVideo';
import { useMediaManagementContext } from '../../contexts/MediaManagementProvider/MediaManagementContext';
import { useMeetCoreClient } from '../../contexts/MeetCoreClientContext';
import { MeetingRecorderProvider } from '../../contexts/MeetingRecorderContext';
import { WaitingRoomProvider } from '../../contexts/WaitingRoomContext';
import { useBreakoutRoomsController } from '../../hooks/breakoutRooms/useBreakoutRoomsController';
import { useBreakoutRoomsFeed } from '../../hooks/breakoutRooms/useBreakoutRoomsFeed';
import { useIsRecordingInProgressReceiver } from '../../hooks/bridges/useIsRecordingInProgressReceiver';
import { useRaiseHandReceiver } from '../../hooks/bridges/useRaiseHandReceiver';
import { useJoinFlow } from '../../hooks/protonMeetContainer/useJoinFlow';
import { useMeetingCleanup } from '../../hooks/protonMeetContainer/useMeetingCleanup';
import { useMeetingInfoHydration } from '../../hooks/protonMeetContainer/useMeetingInfoHydration';
import { useMlsSession } from '../../hooks/protonMeetContainer/useMlsSession';
import { useReloadIfNewVersionAvailableOnMount } from '../../hooks/protonMeetContainer/useReloadIfNewVersionAvailableOnMount';
import { useRoomEventHandlers } from '../../hooks/protonMeetContainer/useRoomEventHandlers';
import { getLeaveModalType, useShowMeetingEnded } from '../../hooks/protonMeetContainer/useShowMeetingEnded';
import { useMeetingSetup } from '../../hooks/srp/useMeetingSetup';
import { useAssignHost } from '../../hooks/useAssignHost';
import { useConnectionHealthCheck } from '../../hooks/useConnectionHealthCheck';
import { useDisplayName } from '../../hooks/useDisplayName';
import { useKeyManagement } from '../../hooks/useKeyManagement';
import { useLiveKitConnection } from '../../hooks/useLiveKitConnection';
import { usePageVisibilityHandler } from '../../hooks/usePageVisibilityHandler';
import { useParticipantNameMap } from '../../hooks/useParticipantNameMap';
import { usePictureInPicture } from '../../hooks/usePictureInPicture/usePictureInPicture';
import { useStableCallback } from '../../hooks/useStableCallback';
import { useWakeLock } from '../../hooks/useWakeLock';
import { getMeetingExpiredHostModalType } from '../../meetingConnection/useConnectionReactions';
import { useMeetingConnection } from '../../meetingConnection/useMeetingConnection';
import { TrackedLoaderPage } from '../../telemetry/TrackedLoaderPage';
import { markPrejoinLoaderUnmount } from '../../telemetry/loadPerformance';
import { sendMeetingLeft } from '../../telemetry/meetingLeft';
import { useJoinTelemetryDimensions } from '../../telemetry/useJoinTelemetryDimensions';
import type { JoinLocationState } from '../../types';
import type { ProtonMeetKeyProvider } from '../../utils/ProtonMeetKeyProvider';
import { clearAttachmentStore } from '../../utils/chatAttachments/attachmentStore';
import { clearChatUploads } from '../../utils/chatAttachments/uploadStore';
import { cleanupWasmDependencies } from '../../utils/wasmUtils';
import { MeetContainer } from '../MeetContainer';
import { PrejoinContainer } from '../PrejoinContainer/PrejoinContainer';

interface ProtonMeetContainerProps {
    keyProvider: ProtonMeetKeyProvider;
    user?: UserModel | null;
}

export const ProtonMeetContainer = ({ keyProvider }: ProtonMeetContainerProps) => {
    const dispatch = useMeetDispatch();
    const store = useMeetStore();
    const isGuest = useMeetSelector(selectIsGuest);
    const userId = useMeetSelector(selectUserId);
    const { isPaidUser, isSubUser } = useMeetSelector(selectSubscriptionStatus);
    const isLocalParticipantAdminOrHost = useMeetSelector(selectIsLocalParticipantAdminOrHost);
    const hasAnotherAdmin = useMeetSelector(selectHasAnotherAdmin);

    const meetUpsellEnabled = useFlag('MeetUpsell');

    useWakeLock();

    const location = useLocation<JoinLocationState | undefined>();

    const [isInstantJoin, setIsInstantJoin] = useState(location.state?.instantJoin === true);

    const { initializeDevices } = useMediaManagementContext();

    const meetingLinkNameRef = useRef<string>('');

    const { reportMeetError } = useMeetErrorReporting();

    const {
        connectWithStunFallbackToTurnRelay,
        isUsingTurnRelay,
        joiningLoaderHeader,
        joiningLoaderSubtitle,
        clearLoaderState,
    } = useLiveKitConnection({ reportMeetError });

    const history = useHistory();

    const joinError = useMeetSelector(selectJoinError);

    const { urlMeetingLinkName, urlMeetingPassword, isUrlMeetingPasswordInvalid } = useMeetingSetup();

    const instantMeetingRef = useRef(!urlMeetingLinkName);

    const joinTelemetryDimensions = useJoinTelemetryDimensions({
        meetingLinkName: urlMeetingLinkName,
        isInstant: instantMeetingRef.current,
    });

    const { isReadyToDecrypt } = useMeetingInfoHydration({
        meetingLinkName: urlMeetingLinkName,
        meetingPassword: urlMeetingPassword,
        isMeetingPasswordInvalid: isUrlMeetingPasswordInvalid,
        instantMeeting: instantMeetingRef.current,
    });

    const { displayName, setDisplayName } = useDisplayName({ isGuest, userId, isInstantJoin });

    const joinedRoom = useMeetSelector(selectJoinedRoom);
    const isReconnecting = useMeetSelector(selectIsReconnecting);
    const reconnectionFailed = useMeetSelector(selectReconnectionFailed);
    const isInMeeting = useMeetSelector(selectIsInMeeting);
    const isConnectionLost = useMeetSelector(selectIsConnectionLost);
    const prejoinParticipantCount = useMeetSelector(selectPrejoinParticipantCount);

    const meetingLinkName = useMeetSelector(selectMeetingLinkName);
    const meetingPassword = useMeetSelector(selectMeetingPassword);

    const isGuestAdmin = useMeetSelector(selectIsGuestAdmin);

    // Stable ref to break the circular dependency between useConnectionHealthCheck and performFullReconnection
    const triggerFullReconnectionRef = useRef<(reason: RejoinReasonInfo) => void>(() => {});

    const accessTokenRef = useRef<string | null>(null);
    const decryptionKeyRef = useRef<CryptoKey | null>(null);

    const { getParticipants, updateAdminParticipant, getQueryParticipantsCount } = useParticipantNameMap(
        meetingLinkName,
        decryptionKeyRef
    );

    const {
        stopPiP,
        startPiP,
        onScreenShareEnded,
        isPipActive,
        pipContainer,
        canvas,
        tracksLength,
        preparePictureInPicture,
        pictureInPictureWarmup,
        pipCleanup,
    } = usePictureInPicture({
        isDisconnected: isReconnecting || reconnectionFailed,
    });

    const joinedRoomLoggedRef = useRef(false);

    const meetCoreClient = useMeetCoreClient();
    const room = useRoomContext();

    const meetingLinkRef = useRef<string | null>(null);
    const { setMeetingEndedModal, showMeetingEnded } = useShowMeetingEnded(meetingLinkRef);

    useIsRecordingInProgressReceiver();
    useRaiseHandReceiver();

    const isMeetSeamlessKeyRotationEnabled = useFlag('MeetSeamlessKeyRotationEnabled');

    const {
        keyRotationScheduler,
        currentKeyRef,
        lastEpochRef,
        mlsGroupStateRef,
        refreshMlsGroupState,
        getGroupKeyInfo,
        onNewGroupKeyInfo,
        reportMLSRelatedError,
    } = useKeyManagement({
        keyProvider,
    });

    // TODO MEET-1554: remove with the MeetConnectionOwner flag
    const { allowHealthCheck, disallowHealthCheck } = useConnectionHealthCheck({
        mlsGroupStateRef,
        onMlsFailed: () => triggerFullReconnectionRef.current(RejoinReasonInfo.EpochMismatch),
    });

    const { mlsSetupDone, handleMlsSetup } = useMlsSession({
        getGroupKeyInfo,
        onNewGroupKeyInfo,
        updateAdminParticipant,
        currentKeyRef,
        refreshMlsGroupState,
    });

    const cleanupMlsState = useCallback(() => {
        mlsSetupDone.current = false;
        cleanupWasmDependencies();
        if (isMeetSeamlessKeyRotationEnabled) {
            keyRotationScheduler.clean();
        } else {
            keyProvider.cleanCurrent();
        }
        lastEpochRef.current = null;
    }, [isMeetSeamlessKeyRotationEnabled, keyRotationScheduler, keyProvider, lastEpochRef, mlsSetupDone]);

    const {
        isReconnecting: isRejoinRunning,
        isSwitchingRoomRef,
        websocketUrlRef,
        performFullReconnection,
        switchRoom,
        cancelReconnection,
        connectWithMls,
        leave,
        connectionPath,
    } = useMeetingConnection({
        meetingLinkRef,
        meetingLinkNameRef,
        meetingPassword,
        displayName,
        decryptionKeyRef,
        mlsSetupDone,
        accessTokenRef,
        keyProvider,
        keyRotationScheduler,
        handleMlsSetup,
        reportMLSRelatedError,
        connectWithStunFallbackToTurnRelay,
        cleanupMlsState,
        allowHealthCheck,
        disallowHealthCheck,
        initializeDevices,
        getParticipants,
        getQueryParticipantsCount,
        reportMeetError,
        triggerFullReconnectionRef,
        stopPiP,
        instantMeetingRef,
        joinedRoomLoggedRef,
    });

    useBreakoutRoomsFeed({ decryptionKeyRef, getParticipants });
    useBreakoutRoomsController({ switchRoom });

    const { cleanupMeeting } = useMeetingCleanup({
        instantMeetingRef,
        meetingLinkNameRef,
        decryptionKeyRef,
        disallowHealthCheck,
        cleanupMlsState,
        stopPiP,
        cancelReconnection,
        leave,
    });

    usePageVisibilityHandler({ joinedRoom });

    const assignHost = useAssignHost(accessTokenRef.current as string, urlMeetingLinkName);

    const { liveKitConnectionState } = useRoomEventHandlers({
        joinedRoom,
        disallowHealthCheck,
        cleanupMlsState,
        stopPiP,
        joinedRoomLoggedRef,
        instantMeetingRef,
        mlsSetupDone,
        isReconnecting: isRejoinRunning,
        isSwitchingRoomRef,
        switchRoom,
        meetingLinkRef,
        meetingLinkNameRef,
        triggerFullReconnectionRef,
        cancelReconnection,
        reportMeetError,
        connectionPath,
    });

    const { joinMeeting, joinInstantMeeting, waitingRoomProviderProps } = useJoinFlow({
        urlMeetingLinkName,
        urlMeetingPassword,
        isInstantJoin,
        setDisplayName,
        connectWithMls,
        websocketUrlRef,
        decryptionKeyRef,
        accessTokenRef,
        meetingLinkRef,
        meetingLinkNameRef,
        joinedRoomLoggedRef,
        isUsingTurnRelay,
        reportMeetError,
        displayName,
        cleanupMlsState,
        disallowHealthCheck,
        leave,
        joinTelemetryDimensions,
        connectionPath,
    });

    useEffect(() => {
        return () => {
            dispatch(resetMeetingState());
            dispatch(setIsHostEndingAtTimeLimit(false));
            clearAttachmentStore();
            clearChatUploads();
        };
    }, [dispatch]);

    const prepareUpsell = () => {
        if (selectIsHostEndingAtTimeLimit(store.getState())) {
            return;
        }

        if (!meetUpsellEnabled) {
            if (isGuest) {
                history.push(meetingLinkRef.current as string);
            } else {
                history.push('/dashboard');
            }
            return;
        }

        showMeetingEnded(getLeaveModalType({ isGuest, isLocalParticipantAdminOrHost, isPaidUser, isSubUser }));
    };

    const handleLeave = () => {
        sendMeetingLeft('user');
        cleanupMeeting();
        clearLoaderState();
        prepareUpsell();
    };

    const endMeetingForAll = async () => {
        try {
            await meetCoreClient.endMeeting();
        } catch (error) {
            reportMeetError('Unable to end meeting for all', { context: { error } });
            throw error;
        }
    };

    const handleEndMeeting = async () => {
        await endMeetingForAll();
        sendMeetingLeft('meeting_ended');
        cleanupMeeting({ meetingEnded: true });
    };

    const handleMeetingExpired = async () => {
        if (isLocalParticipantAdminOrHost || isGuestAdmin) {
            dispatch(setIsHostEndingAtTimeLimit(true));
            setMeetingEndedModal(getMeetingExpiredHostModalType({ isPaidUser, isSubUser }));
            const meetingEnded = await endMeetingForAll().then(
                () => true,
                () => false
            );
            if (selectIsHostEndingAtTimeLimit(store.getState())) {
                sendMeetingLeft('meeting_ended');
                cleanupMeeting({ meetingEnded });
                // TODO MEET-1554: remove with the MeetConnectionOwner flag
                if (!leave) {
                    history.push('/dashboard');
                }
            }
        } else {
            // Match the copy shown when the server ends the meeting for the same reason
            dispatch(
                setMeetingEndedReason({ reason: MeetingEndedReasons.TimeLimitExceeded, isLocalParticipantHost: false })
            );
            sendMeetingLeft('meeting_ended');
            handleLeave();
            setMeetingEndedModal();
        }
    };

    const handleMeetingLockToggle = useStableCallback(async () => {
        const result = await dispatch(
            toggleMeetingLockThunk({
                meetingLinkName: urlMeetingLinkName,
                accessToken: accessTokenRef.current as string,
            })
        );
        if (toggleMeetingLockThunk.fulfilled.match(result)) {
            sendMeetActionsEvent(TelemetryMeetActionsEvents.meeting_lock_toggled, {
                state: toToggleState(result.payload),
            });
        }
    });

    useBeforeUnload(joinedRoom || isReconnecting);

    useEffect(() => {
        if (!joinedRoom) {
            return;
        }

        // Not `unload`: Chromium-based browsers block unload listeners by default, `pagehide` runs on every page exit
        const handlePageHide = () => {
            // TODO MEET-1554: remove with the MeetConnectionOwner flag
            if (leave) {
                void leave({ reason: 'pageHide' });
                return;
            }
            void room.disconnect();
            meetCoreClient.leaveMeeting().catch((error: unknown) => {
                reportMeetError('Error leaving meeting', { context: { error } });
            });
        };

        window.addEventListener('pagehide', handlePageHide);
        return () => {
            window.removeEventListener('pagehide', handlePageHide);
        };
    }, [joinedRoom, room, meetCoreClient, reportMeetError, leave]);

    const handleInstantJoin = async () => {
        if (isInstantJoin) {
            await joinInstantMeeting(displayName);
        }

        setIsInstantJoin(false);
    };

    useEffect(() => {
        void handleInstantJoin();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useReloadIfNewVersionAvailableOnMount();

    useEffect(() => {
        if (!joinedRoom) {
            return;
        }

        const unblock = history.block((_location, action) => {
            if (action === 'POP') {
                if (!isLocalParticipantAdminOrHost || hasAnotherAdmin) {
                    if (
                        [...room.localParticipant.videoTrackPublications.values()].some(
                            (publication) => publication.source === Track.Source.ScreenShare
                        )
                    ) {
                        dispatch(setPopupStateValue({ popup: PopUpControls.ScreenShareLeaveWarning, value: true }));
                    } else {
                        dispatch(setPopupStateValue({ popup: PopUpControls.LeaveMeetingParticipant, value: true }));
                    }
                    return false;
                } else if (isLocalParticipantAdminOrHost && !hasAnotherAdmin) {
                    dispatch(setPopupStateValue({ popup: PopUpControls.LeaveMeeting, value: true }));
                    return false;
                } else {
                    dispatch(setPopupStateValue({ popup: PopUpControls.LeaveMeetingParticipant, value: true }));
                    return false;
                }
            }

            return undefined;
        });

        return () => {
            unblock();
        };
    }, [
        joinedRoom,
        isLocalParticipantAdminOrHost,
        hasAnotherAdmin,
        history,
        dispatch,
        room.localParticipant.videoTrackPublications,
    ]);

    const getKeychainIndexInformation = useCallback(() => {
        return keyProvider.getKeychainIndexInformation() ?? [];
    }, [keyProvider]);

    const getDecryptionKey = useCallback(() => decryptionKeyRef.current, []);

    if (!isReadyToDecrypt) {
        // Same loader as the bootstrap one, so the SRP handshake reads as a continuation of app startup
        return <TrackedLoaderPage onUnmount={markPrejoinLoaderUnmount} />;
    }

    const handleJoin = instantMeetingRef.current ? joinInstantMeeting : joinMeeting;

    return (
        <div className="h-full w-full">
            <WaitingRoomProvider {...waitingRoomProviderProps}>
                {isInMeeting && room && displayName ? (
                    <MeetingRecorderProvider>
                        <MeetContainer
                            displayName={displayName}
                            handleLeave={handleLeave}
                            handleEndMeeting={handleEndMeeting}
                            handleMeetingExpired={handleMeetingExpired}
                            handleMeetingLockToggle={handleMeetingLockToggle}
                            startPiP={startPiP}
                            onScreenShareEnded={onScreenShareEnded}
                            pipContainer={pipContainer}
                            pictureInPictureWarmup={pictureInPictureWarmup}
                            pipCleanup={pipCleanup}
                            preparePictureInPicture={preparePictureInPicture}
                            instantMeeting={instantMeetingRef.current}
                            assignHost={assignHost}
                            getKeychainIndexInformation={getKeychainIndexInformation}
                            getDecryptionKey={getDecryptionKey}
                            liveKitConnectionState={liveKitConnectionState}
                            onSimulateReconnection={() => dispatch(setReconnectionFailed(true))}
                            websocketUrl={websocketUrlRef.current}
                        />
                    </MeetingRecorderProvider>
                ) : (
                    <PrejoinContainer
                        handleJoin={handleJoin}
                        meetingLinkName={urlMeetingLinkName}
                        instantMeeting={instantMeetingRef.current}
                        participantsCount={prejoinParticipantCount}
                        displayName={displayName}
                        setDisplayName={setDisplayName}
                        isInstantJoin={isInstantJoin}
                        joiningLoaderHeader={joiningLoaderHeader}
                        joiningLoaderSubtitle={joiningLoaderSubtitle}
                        joinTelemetryDimensions={joinTelemetryDimensions}
                    />
                )}
            </WaitingRoomProvider>

            {isConnectionLost && (
                <ConnectionLostModal
                    onRejoin={() => {
                        dispatch(setReconnectionFailed(false));
                        void performFullReconnection(RejoinReasonInfo.Other, { manual: true }).then((status) => {
                            if (status !== 'joined' && status !== 'failed') {
                                return;
                            }
                            sendMeetActionsEvent(TelemetryMeetActionsEvents.connection_lost_modal_answered, {
                                action: 'rejoin',
                                outcome: status === 'joined' ? 'success' : 'failed',
                            });
                        });
                    }}
                    onLeave={() => {
                        sendMeetActionsEvent(TelemetryMeetActionsEvents.connection_lost_modal_answered, {
                            action: 'leave',
                            outcome: 'success',
                        });
                        sendMeetingLeft('user');
                        dispatch(setReconnectionFailed(false));
                        cleanupMeeting();
                    }}
                />
            )}
            {joinError && (
                <JoinErrorModal
                    joinError={joinError}
                    onRetry={() => {
                        dispatch(setJoinError(null));
                        // Same as the prejoin's Join button: this click is the user gesture the playback context needs
                        room.startAudio().catch(noop);
                        void handleJoin(displayName);
                    }}
                    onClose={() => dispatch(setJoinError(null))}
                />
            )}
            {joinedRoom && !!canvas && isPipActive && isFirefox() ? (
                <PiPPreviewVideo
                    canvas={canvas}
                    onClose={() => {
                        void stopPiP();
                    }}
                    tracksLength={tracksLength}
                />
            ) : null}
        </div>
    );
};
