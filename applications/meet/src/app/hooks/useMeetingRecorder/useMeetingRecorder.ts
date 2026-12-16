import { useEffect, useRef } from 'react';

import { useRoomContext, useTracks } from '@livekit/components-react';
import type { PublicKeyReference } from '@protontech/crypto';
import { RoomEvent, Track } from 'livekit-client';
import { c } from 'ttag';

import { useGetUserKeys } from '@proton/account/userKeys/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import { selectParticipantDecryptedNameMap } from '@proton/meet/store/slices/participants/participantsSlice';
import {
    addParticipantRecording,
    removeParticipantRecording,
    selectHasRecordingPermissions,
    selectIsLocalParticipantRecording,
    startLocalRecordingTimer,
    stopLocalRecordingTimer,
} from '@proton/meet/store/slices/recordingStatusSlice';
import { recordingFailed, recordingProcessing, recordingReady } from '@proton/meet/store/slices/recordingsSlice';
import { selectUserId } from '@proton/meet/store/slices/userSlice';
import { TimeoutError } from '@proton/meet/utils/withTimeout';
import { wait } from '@proton/shared/lib/helpers/promise';
import { useFlag } from '@proton/unleash/useFlag';
import noop from '@proton/utils/noop';

import { useSortedPagedParticipants } from '../../contexts/ParticipantsProvider/SortedParticipantsProvider';
import { RecordingStatus } from '../../types';
import { retry } from '../../utils/retry';
import type { RecordingStopReason } from '../telemetry/types';
import { useIsLargerThanMd } from '../useIsLargerThanMd';
import { useIsNarrowHeight } from '../useIsNarrowHeight';
import { useStableCallback } from '../useStableCallback';
import { useIsRecordingSupported } from './hooks/useIsRecordingSupported';
import { useRecordedTracks } from './hooks/useRecordedTracks';
import { useRecordingCodec } from './hooks/useRecordingCodec';
import { useRecordingScene } from './hooks/useRecordingScene';
import { useRecordingStatusPublish } from './hooks/useRecordingStatusPublish';
import { useRecordingTelemetry } from './hooks/useRecordingTelemetry';
import { useTrackPublishedSubscriber } from './hooks/useTrackPublishedSubscriber';
import { isWebCodecsRecordingSupported } from './mediaEncoder/capabilities';
import { RecordingSession } from './recordingSession/recordingSession';

export interface FinishRecordingOptions {
    stopReason: RecordingStopReason;
    hasRecordedData?: boolean;
}

const getErrorName = (error: unknown) => (error instanceof Error ? error.name : 'UnknownError');

export const useMeetingRecorder = () => {
    const isRecordingEncryptionEnabled = useFlag('MeetRecordingEncryption');

    const hasRecordingPermissions = useMeetSelector(selectHasRecordingPermissions);
    const isRecordingSupported = useIsRecordingSupported();
    const recordingCodec = useRecordingCodec({ enabled: hasRecordingPermissions && isRecordingSupported });

    const room = useRoomContext();
    const dispatch = useMeetDispatch();
    const { reportMeetError } = useMeetErrorReporting();
    const { createNotification } = useNotifications();
    const getUserKeys = useGetUserKeys();

    const isLocalRecording = useMeetSelector(selectIsLocalParticipantRecording);
    const userId = useMeetSelector(selectUserId);

    const isLargerThanMd = useIsLargerThanMd();
    const isNarrowHeight = useIsNarrowHeight();

    const cameraTracks = useTracks([Track.Source.Camera]);
    const screenShareTracks = useTracks([Track.Source.ScreenShare]);
    const audioTracks = useTracks([Track.Source.Microphone, Track.Source.ScreenShareAudio]);

    const pagedParticipants = useSortedPagedParticipants();
    const participantDecryptedNameMap = useMeetSelector(selectParticipantDecryptedNameMap);

    const recordedTracks = useRecordedTracks({ pagedParticipants, cameraTracks, screenShareTracks });
    const scene = useRecordingScene({
        recordedTracks,
        participantDecryptedNameMap,
        isLargerThanMd,
        isNarrowHeight,
    });

    const { sendTelemetryRecordingStats } = useRecordingTelemetry(recordingCodec);

    const publishRecordingStatus = useRecordingStatusPublish(
        isLocalRecording ? RecordingStatus.Started : RecordingStatus.Stopped
    );

    const sessionRef = useRef<RecordingSession | null>(null);
    const lastSessionRef = useRef<RecordingSession | null>(null);

    // Keep the recording identity that changes on a full reconnection.
    const localRecordingIdentityRef = useRef(room.localParticipant.identity);
    const recordedRoomNameRef = useRef(room.name);

    const markRecordingStopped = () => {
        dispatch(stopLocalRecordingTimer());
        dispatch(removeParticipantRecording(localRecordingIdentityRef.current));
    };

    const cleanupSession = async () => {
        const session = sessionRef.current;
        if (!session) {
            return;
        }
        sessionRef.current = null;
        lastSessionRef.current = session;
        await session.cleanup();
        publishRecordingStatus(RecordingStatus.Stopped).catch(noop);
        markRecordingStopped();
    };

    useEffect(() => {
        if (!isLocalRecording) {
            return;
        }
        sessionRef.current?.updateScene(scene);
    }, [scene, isLocalRecording]);

    useEffect(() => {
        if (!isLocalRecording) {
            return;
        }
        sessionRef.current?.updateRecordedTracks(recordedTracks);
    }, [recordedTracks, isLocalRecording]);

    useEffect(() => {
        if (!isLocalRecording) {
            return;
        }
        sessionRef.current?.updateAudioTracks(audioTracks);
    }, [audioTracks, isLocalRecording]);

    useTrackPublishedSubscriber({ enabled: isLocalRecording, room });

    const announceRecordingToPeers = useStableCallback(async () => {
        await retry(async () => {
            if (!sessionRef.current?.isActive()) {
                return;
            }

            await publishRecordingStatus(RecordingStatus.Started);
        });
    });

    const stopRecording = useStableCallback(async (stopReason: RecordingStopReason) => {
        const session = sessionRef.current;
        if (!session || !session.isActive()) {
            return null;
        }

        try {
            const recording = await session.stop();

            // Sending telemetry before resetting recording duration counter.
            sendTelemetryRecordingStats({
                outcome: recording?.size ? 'ready' : 'empty',
                stopReason,
                size: recording?.size,
                stopTelemetry: session.getStopTelemetry(),
            });

            markRecordingStopped();

            return recording;
        } catch (error) {
            sendTelemetryRecordingStats({
                outcome: 'failed',
                stopReason,
                stopTelemetry: session.getStopTelemetry(),
                failureName: getErrorName(error),
            });

            if (error instanceof TimeoutError) {
                reportMeetError('MeetingRecording Error: Stop recording timed out', {
                    context: { error: error.message, ...session.getDiagnostics(), ...session.getStopTelemetry() },
                });
                throw error;
            }

            reportMeetError('MeetingRecording Error: Failed to stop recording', {
                context: {
                    error: error instanceof Error ? error.message : String(error),
                    name: error instanceof Error ? error.name : 'UnknownError',
                },
            });
            throw error;
        }
    });

    const finishRecording = useStableCallback(
        async ({ stopReason, hasRecordedData = true }: FinishRecordingOptions) => {
            const session = sessionRef.current;
            if (!session?.isActive()) {
                return;
            }

            if (hasRecordedData) {
                dispatch(recordingProcessing());
            }

            try {
                const [recording] = await Promise.all([
                    stopRecording(stopReason),
                    hasRecordedData ? wait(1000) : undefined,
                ]);

                if (!recording || recording.size === 0) {
                    reportMeetError('MeetingRecording Error: empty or missing recording', {
                        context: {
                            recordingExists: !!recording,
                            size: recording?.size ?? 0,
                        },
                    });

                    session.setOutcome('empty');
                    if (hasRecordedData) {
                        dispatch(recordingFailed());
                    } else {
                        createNotification({
                            type: 'error',
                            text: c('Error').t`Not enough storage space to record. Free up space and try again.`,
                        });
                    }

                    return;
                }

                session.setOutcome('ready');
                dispatch(recordingReady(recording));
            } catch (error) {
                session.setOutcome('failed', error);
                reportMeetError('MeetingRecording Error: Failed to finish recording', {
                    context: {
                        error: error instanceof Error ? error.message : String(error),
                        name: error instanceof Error ? error.name : 'UnknownError',
                    },
                });
                dispatch(recordingFailed());
            } finally {
                await cleanupSession();
            }
        }
    );

    useEffect(() => {
        const finishOrRebindLocalRecording = () => {
            if (!sessionRef.current?.isActive()) {
                return;
            }
            if (room.name !== recordedRoomNameRef.current) {
                void finishRecording({ stopReason: 'room_switch' });
                return;
            }
            const newIdentity = room.localParticipant.identity;
            const previousIdentity = localRecordingIdentityRef.current;
            if (!newIdentity || newIdentity === previousIdentity) {
                return;
            }
            localRecordingIdentityRef.current = newIdentity;
            dispatch(removeParticipantRecording(previousIdentity));
            dispatch(addParticipantRecording(newIdentity));
            void announceRecordingToPeers();
        };

        room.on(RoomEvent.Connected, finishOrRebindLocalRecording);
        room.on(RoomEvent.Reconnected, finishOrRebindLocalRecording);

        return () => {
            room.off(RoomEvent.Connected, finishOrRebindLocalRecording);
            room.off(RoomEvent.Reconnected, finishOrRebindLocalRecording);
        };
    }, [room, dispatch, announceRecordingToPeers, finishRecording]);

    const handleStorageFull = useStableCallback((hasWrittenData: boolean) => {
        if (hasWrittenData) {
            createNotification({
                type: 'warning',
                text: c('Error').t`Your browser ran out of storage space. We saved the recording up to this point.`,
            });
        }
        void finishRecording({ stopReason: 'storage_full', hasRecordedData: hasWrittenData });
    });

    const handleWriteError = useStableCallback((hasWrittenData: boolean) => {
        if (hasWrittenData) {
            createNotification({
                type: 'warning',
                text: c('Error').t`Recording stopped because it could not be saved. We kept it up to this point.`,
            });
        }
        void finishRecording({ stopReason: 'write_error', hasRecordedData: hasWrittenData });
    });

    const handleEncoderError = useStableCallback(() => {
        createNotification({
            type: 'error',
            text: c('Error').t`Recording stopped unexpectedly. Start a new recording to continue.`,
        });
        void finishRecording({ stopReason: 'encoder_error' });
    });

    const startRecording = useStableCallback(async () => {
        if (!recordingCodec) {
            reportMeetError('MeetingRecording Error: codec detection not ready at startRecording');
            return;
        }

        try {
            let encryptionKey: PublicKeyReference | undefined;

            if (isRecordingEncryptionEnabled) {
                const userKeys = await getUserKeys();

                if (!userKeys.length) {
                    reportMeetError('MeetingRecording Error: no userKeys available yet');
                    return;
                }

                encryptionKey = userKeys[0].publicKey;
            }

            const session = new RecordingSession({
                codec: recordingCodec,
                isWebCodecs: isWebCodecsRecordingSupported(),
                userId,
                reportMeetError,
                onRuntimeError: (error) => {
                    sendTelemetryRecordingStats({
                        outcome: 'failed',
                        stopReason: 'runtime_error',
                        stopTelemetry: sessionRef.current?.getStopTelemetry(),
                        failureName: getErrorName(error),
                    });
                    void cleanupSession();
                },
                onStorageFull: handleStorageFull,
                onWriteError: handleWriteError,
                onEncoderError: handleEncoderError,
            });
            sessionRef.current = session;

            await session.start({
                initialScene: scene,
                initialAudioTracks: audioTracks,
                initialRecordedTracks: recordedTracks,
                encryptionKey,
            });

            localRecordingIdentityRef.current = room.localParticipant.identity;
            recordedRoomNameRef.current = room.name;
            dispatch(addParticipantRecording(room.localParticipant.identity));
            dispatch(startLocalRecordingTimer());

            void publishRecordingStatus(RecordingStatus.Started);
        } catch (error) {
            sendTelemetryRecordingStats({
                outcome: 'start_failed',
                stopTelemetry: sessionRef.current?.getStopTelemetry(),
                failureName: getErrorName(error),
            });

            reportMeetError('MeetingRecording Error: Failed to start recording', {
                context: {
                    error: error instanceof Error ? error.message : String(error),
                    name: error instanceof Error ? error.name : 'UnknownError',
                    recordingCodec,
                },
            });

            await cleanupSession();
            throw error;
        }
    });

    // Finalize the recording so the download modal can pick it up, even if the
    // meeting view unmounts (e.g., the meeting ended).
    const handleUnmount = useStableCallback(async () => {
        if (sessionRef.current?.isActive()) {
            void finishRecording({ stopReason: 'unmounted' });
        } else {
            void cleanupSession();
        }
    });

    useEffect(() => {
        return () => {
            void handleUnmount();
        };
    }, [handleUnmount]);

    const getRecordingDiagnostics = useStableCallback(
        () => (sessionRef.current ?? lastSessionRef.current)?.getDiagnostics() ?? null
    );

    return {
        startRecording,
        stopRecording,
        finishRecording,
        getRecordingDiagnostics,
    };
};
