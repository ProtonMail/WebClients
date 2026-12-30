import { useEffect } from 'react';

import { VideoTrack } from '@livekit/components-react';
import type { Participant } from 'livekit-client';
import { c } from 'ttag';

import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectRaisedHands } from '@proton/meet/store/slices/chatAndReactionsSlice';
import clsx from '@proton/utils/clsx';
import isTruthy from '@proton/utils/isTruthy';

import { RAISE_HAND_EMOJI } from '../../constants';
import { useCameraTrackSubscriptionManager } from '../../contexts/CameraTrackSubscriptionCacheProvider/CameraTrackSubscriptionManagerProvider';
import { useMediaManagementContext } from '../../contexts/MediaManagementProvider/MediaManagementContext';
import { useMirrorSelfView } from '../../hooks/useMirrorSelfView';
import { ParticipantPlaceholder } from '../ParticipantPlaceholder/ParticipantPlaceholder';
import { MicrophoneStatus } from '../ParticipantsLayout/Layouts/shared/ParticipantTile/MicrophoneStatus';
import { useParticipantTileState } from '../ParticipantsLayout/Layouts/shared/ParticipantTile/useParticipantTileState';

interface Props {
    participant: Participant;
    size: 'large' | 'small';
}

export const PictureInPictureTile = ({ participant, size }: Props) => {
    const { identity, isLocal } = participant;

    const isHandRaised = useMeetSelector(selectRaisedHands).includes(identity);

    const { facingMode } = useMediaManagementContext();
    const mirrorSelfView = useMirrorSelfView();
    const { register, removeForcePin } = useCameraTrackSubscriptionManager();

    const {
        participantName,
        isSpeaking,
        cameraTrackRef,
        cameraPublication,
        isMicrophoneOn,
        placeholderStatusLabel,
        shouldShowVideo,
        isPlaceholderShown,
        participantColors: { borderColor, backgroundColor, profileColor },
        ariaLabel,
    } = useParticipantTileState(participant, { isInPictureInPicture: true });

    useEffect(() => {
        if (!cameraPublication) {
            return;
        }

        register(cameraPublication, identity, true);

        return () => {
            removeForcePin(cameraPublication);
        };
    }, [cameraPublication, identity, register, removeForcePin]);

    const tileLabel = [
        ariaLabel,
        // translator: the participant has raised their hand, read by screen readers at the end of a comma-separated list after the name, e.g. "Alice, microphone muted, camera off, hand raised"
        isHandRaised && c('Accessibility').t`hand raised`,
    ]
        .filter(isTruthy)
        .join(', ');

    return (
        // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
        <div
            role="group"
            aria-label={tileLabel}
            className={`picture-in-picture-tile--${size} relative overflow-hidden`}
        >
            {shouldShowVideo && (
                <>
                    <div className="gradient-overlay absolute inset-0 z-up" />
                    <VideoTrack
                        key={cameraPublication?.trackSid}
                        className="w-full h-full object-cover"
                        trackRef={cameraTrackRef}
                        manageSubscription={false}
                        muted={isLocal}
                        style={{
                            transform: isLocal && mirrorSelfView && facingMode === 'user' ? 'scaleX(-1)' : undefined,
                        }}
                        autoPlay
                        playsInline
                    />
                </>
            )}
            {isPlaceholderShown && (
                // Over the video rather than replacing it: adaptiveStream pauses a track left without an element
                <div className={shouldShowVideo ? 'absolute inset-0 z-up' : 'w-full h-full'}>
                    <ParticipantPlaceholder
                        participantName={participantName}
                        viewSize="pictureInPicture"
                        backgroundColor={backgroundColor}
                        profileColor={profileColor}
                        statusLabel={placeholderStatusLabel}
                    />
                </div>
            )}

            {isSpeaking && (
                <div
                    className={clsx(
                        // Above the placeholder that covers a stalled video
                        'picture-in-picture-tile-border absolute inset-0 pointer-events-none z-up',
                        `${isPlaceholderShown ? borderColor : 'tile-border-1'}-small`
                    )}
                />
            )}

            {isHandRaised && (
                <span
                    aria-hidden="true"
                    className="absolute top-custom left-custom text-3xl lh100 z-up"
                    style={{ '--top-custom': '0.375rem', '--left-custom': '0.375rem' }}
                >
                    {RAISE_HAND_EMOJI}
                </span>
            )}

            <div
                className="absolute top-custom right-custom flex z-up"
                style={{ '--top-custom': '0.5rem', '--right-custom': '0.5rem' }}
            >
                <MicrophoneStatus
                    participant={participant}
                    isMicrophoneOn={isMicrophoneOn}
                    isSpeaking={isSpeaking}
                    viewSize="xsmall"
                />
            </div>

            <span
                aria-hidden="true"
                className="absolute left-custom bottom-custom max-w-custom text-xs meet-font-weight color-norm text-ellipsis z-up"
                style={{ '--left-custom': '0.625rem', '--bottom-custom': '0.625rem', '--max-w-custom': '85%' }}
            >
                {participantName}
            </span>
        </div>
    );
};
