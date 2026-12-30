import { useParticipantTracks } from '@livekit/components-react';
import type { Participant, RemoteTrackPublication } from 'livekit-client';
import { Track } from 'livekit-client';
import { c } from 'ttag';

import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectIsWebsocketReconnecting } from '@proton/meet/store/slices/connectionSlice';
import { selectDisplayName } from '@proton/meet/store/slices/currentMeeting';
import {
    selectInitialCameraState,
    selectIsCameraInitializing,
} from '@proton/meet/store/slices/deviceManagementSlice/selectors';
import {
    selectParticipantIsHostOrAdmin,
    selectParticipantName,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { selectMeetSettings, selectParticipantsWithDisabledVideos } from '@proton/meet/store/slices/settings';
import { useFlag } from '@proton/unleash/useFlag';

import { useIsDocumentVisible } from '../../../../../hooks/useIsDocumentVisible';
import { useParticipantDisplayColors } from '../../../../../hooks/useParticipantDisplayColors';
import { shouldShowParticipantVideo } from '../../../../../utils/shouldShowParticipantVideo';
import { getParticipantTileAriaLabel } from './getParticipantTileAriaLabel';
import { useDebouncedSpeakingStatus } from './useDebouncedSpeakingStatus';
import { useFrozenVideoStage } from './useFrozenVideoStage';
import { useIsPublicationEnabled } from './useIsPublicationEnabled';
import { useIsReceivingVideoFrames } from './useIsReceivingVideoFrames';

interface ParticipantTileStateOptions {
    isRefreshing?: boolean;
    isInPictureInPicture?: boolean;
}

export const useParticipantTileState = (
    participant: Participant,
    { isRefreshing = false, isInPictureInPicture = false }: ParticipantTileStateOptions = {}
) => {
    const { identity, isLocal } = participant;
    const isFrozenVideoIndicatorEnabled = useFlag('MeetFrozenVideoIndicator');

    const displayName = useMeetSelector(selectDisplayName);
    const participantName =
        useMeetSelector((state) => selectParticipantName(state, identity)) ||
        (isLocal ? displayName : c('Info').t`Loading...`);
    const isHost = useMeetSelector((state) => selectParticipantIsHostOrAdmin(state, identity));

    const { disableVideos } = useMeetSelector(selectMeetSettings);
    const participantsWithDisabledVideos = useMeetSelector(selectParticipantsWithDisabledVideos);

    // Suppress the local self-view only during that init window, afterwards it follows the real camera state
    const isCameraInitializing = useMeetSelector(selectIsCameraInitializing);
    const initialCameraState = useMeetSelector(selectInitialCameraState);

    const isWebsocketReconnecting = useMeetSelector(selectIsWebsocketReconnecting);

    const isSpeaking = useDebouncedSpeakingStatus(participant);

    const [cameraTrackRef] = useParticipantTracks([Track.Source.Camera], identity);
    const cameraPublication = cameraTrackRef?.publication;
    const [microphoneTrackRef] = useParticipantTracks([Track.Source.Microphone], identity);
    const microphonePublication = microphoneTrackRef?.publication;

    const isMicrophoneOn = !!microphonePublication?.track && !microphonePublication.track.isMuted;
    const isCameraOn = !!cameraPublication?.track && !cameraPublication.track.isMuted;

    const isDocumentVisible = useIsDocumentVisible();
    // A hidden page unsubscribes its videos, except those a Picture-in-Picture window shows
    const isVideoPlayable = isDocumentVisible || isInPictureInPicture;
    // Frames stop by design in these cases, which the subscription manager's frozen-track check also leaves out.
    // A track the server paused stays expected: the SFU pauses it when this side's downlink cannot carry it, which
    // the tile should show as a poor connection, while the manager skips it because a resubscribe would not help.
    const isRemoteVideoShown =
        !isLocal &&
        isCameraOn &&
        isVideoPlayable &&
        !isRefreshing &&
        !disableVideos &&
        !participantsWithDisabledVideos.includes(identity);
    const isFrozenVideoWatchable = isFrozenVideoIndicatorEnabled && isRemoteVideoShown && !isWebsocketReconnecting;
    const isCameraPublicationEnabled = useIsPublicationEnabled(cameraPublication, isFrozenVideoWatchable);
    const isWatchingForFrozenVideo = isFrozenVideoWatchable && isCameraPublicationEnabled;

    const isReceivingVideoFrames = useIsReceivingVideoFrames(
        cameraPublication as RemoteTrackPublication | undefined,
        (isWebsocketReconnecting && !isLocal && isCameraOn) || isWatchingForFrozenVideo,
        isWatchingForFrozenVideo
    );
    const isRemoteVideoReconnecting = isWebsocketReconnecting && !isLocal && !(isCameraOn && isReceivingVideoFrames);
    const frozenVideoStage = useFrozenVideoStage(isReceivingVideoFrames, isWatchingForFrozenVideo);
    const isVideoStalled = frozenVideoStage !== 'playing';

    const { participantColors } = useParticipantDisplayColors(identity);

    const shouldShowVideo = shouldShowParticipantVideo({
        cameraIsOn: isCameraOn,
        isLocalParticipant: isLocal,
        isLocalVideoSuppressed: isCameraInitializing && !initialCameraState,
        isVideoDisabled:
            disableVideos || participantsWithDisabledVideos.includes(identity) || isRemoteVideoReconnecting,
    });

    const ariaLabel = getParticipantTileAriaLabel({
        participantName,
        isHost,
        isSpeaking,
        isMicrophoneOn,
        isCameraOn: shouldShowVideo,
        isPoorConnection: isVideoStalled,
    });

    return {
        participantName,
        isSpeaking,
        cameraTrackRef,
        cameraPublication,
        microphonePublication,
        isMicrophoneOn,
        placeholderStatusLabel: isRemoteVideoReconnecting ? c('Info').t`Reconnecting…` : undefined,
        shouldShowVideo,
        isVideoStalled,
        isPlaceholderShown: !shouldShowVideo || frozenVideoStage === 'lost',
        participantColors,
        ariaLabel,
    };
};
