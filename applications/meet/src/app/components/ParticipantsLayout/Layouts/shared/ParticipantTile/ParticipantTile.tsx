import { memo, useEffect, useRef, useState } from 'react';

import { VideoTrack } from '@livekit/components-react';
import type { Participant, RemoteTrackPublication } from 'livekit-client';
import { c } from 'ttag';

import { IcArrowsRotate } from '@proton/icons/icons/IcArrowsRotate';
import { meetingLogger } from '@proton/meet/utils/meetingLogger';
import { isMobile, isSafari } from '@proton/shared/lib/helpers/browser';
import { wait } from '@proton/shared/lib/helpers/promise';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';

import { SecurityShield } from '../../../../../atoms/SecurityShield/SecurityShield';
import { useCameraTrackSubscriptionManager } from '../../../../../contexts/CameraTrackSubscriptionCacheProvider/CameraTrackSubscriptionManagerProvider';
import { useMediaManagementContext } from '../../../../../contexts/MediaManagementProvider/MediaManagementContext';
import { useMirrorSelfView } from '../../../../../hooks/useMirrorSelfView';
import { BackgroundEffectInitializingOverlay } from '../../../../BackgroundEffectInitializingOverlay/BackgroundEffectInitializingOverlay';
import { NetworkQualityIndicator } from '../../../../NetworkQualityIndicator/NetworkQualityIndicator';
import { ParticipantPlaceholder } from '../../../../ParticipantPlaceholder/ParticipantPlaceholder';
import { MicrophoneStatus } from './MicrophoneStatus';
import { ParticipantTileReaction } from './ParticipantTileReaction';
import { AUDIO_ICON_SIZE, ICON_SIZE_BY_CIRCLE, INDICATOR_SIZE_BY_SIZE, POSITION_BY_SIZE } from './constants';
import { useParticipantTileState } from './useParticipantTileState';

import './ParticipantTile.scss';

interface ParticipantTileProps {
    participant: Participant;
    viewSize?: 'xsmall' | 'small' | 'medium' | 'large' | 'midLarge';
}

export const ParticipantTile = memo(({ participant, viewSize = 'large' }: ParticipantTileProps) => {
    const isExtraSmall = viewSize === 'xsmall';
    const isSmallTile = viewSize === 'small' || isExtraSmall;
    const isLocalParticipant = participant.isLocal;

    const { register, unregister } = useCameraTrackSubscriptionManager();
    const [isRefreshing, setIsRefreshing] = useState(false);
    const showReloadTrackButton = useFlag('MeetShowReloadTrackButton');

    const { facingMode } = useMediaManagementContext();
    const mirrorSelfView = useMirrorSelfView();

    const {
        participantName,
        isSpeaking,
        cameraTrackRef,
        cameraPublication,
        microphonePublication,
        isMicrophoneOn,
        placeholderStatusLabel,
        shouldShowVideo,
        isVideoStalled,
        isPlaceholderShown,
        participantColors: { borderColor, backgroundColor, profileColor },
        ariaLabel,
    } = useParticipantTileState(participant, { isRefreshing });

    const speakingIndicatorClassName =
        (isPlaceholderShown ? borderColor : 'tile-border-1') + (viewSize === 'large' ? '' : '-small');
    // The placeholder over a stalled video shares the speaker border's z-index, so the border moves after it
    const isPlaceholderOverVideo = shouldShowVideo && isPlaceholderShown;
    const speakerBorder = isSpeaking && (
        <div
            className={clsx(
                'speaker-border absolute top-0 left-0 w-full h-full',
                speakingIndicatorClassName,
                viewSize === 'large' ? 'radius-normal' : 'radius-small'
            )}
        />
    );

    const videoRef = useRef<HTMLVideoElement>(null);
    const [isVideoVertical, setIsVideoVertical] = useState(false);

    // Derive orientation from the rendered video element's intrinsic size rather than publication.dimensions
    useEffect(() => {
        const videoEl = videoRef.current;
        if (!shouldShowVideo || !videoEl) {
            return;
        }

        const updateOrientation = () => {
            const { videoWidth, videoHeight } = videoEl;

            if (videoWidth && videoHeight) {
                setIsVideoVertical(videoWidth < videoHeight);
            }
        };

        updateOrientation();
        videoEl.addEventListener('loadedmetadata', updateOrientation);
        videoEl.addEventListener('resize', updateOrientation);
        return () => {
            videoEl.removeEventListener('loadedmetadata', updateOrientation);
            videoEl.removeEventListener('resize', updateOrientation);
        };
    }, [cameraPublication?.trackSid, shouldShowVideo]);

    // Queue-based subscription: ParticipantTile enqueues work by registering the remote publication.
    // Provider is responsible for subscribing/enabling/quality selection & stuck resets.
    useEffect(() => {
        if (cameraPublication?.trackSid && participant.identity) {
            register(cameraPublication, participant.identity);
            return () => {
                unregister(cameraPublication);
            };
        }
        // Intentionally track sid so we cleanup/re-register on publication changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cameraPublication?.trackSid, participant.identity, register, unregister]);

    const handleRefreshTracks = async () => {
        if (isRefreshing) {
            return;
        }

        setIsRefreshing(true);
        try {
            // Resubscribe video track
            if (cameraPublication) {
                const videoPub = cameraPublication as RemoteTrackPublication;
                const wasSubscribed = videoPub.isSubscribed;
                const wasEnabled = videoPub.isEnabled;

                if (wasSubscribed) {
                    videoPub.setSubscribed(false);
                    await wait(isSafari() ? 500 : 200);
                }

                if (wasSubscribed) {
                    videoPub.setSubscribed(true);
                    await wait(isSafari() ? 500 : 200);
                }

                if (wasEnabled !== undefined) {
                    videoPub.setEnabled(wasEnabled);
                    await wait(isSafari() ? 200 : 50);
                }
            }

            // Resubscribe audio track
            if (microphonePublication) {
                const audioPub = microphonePublication as RemoteTrackPublication;
                const wasSubscribed = audioPub.isSubscribed;
                const wasEnabled = audioPub.isEnabled;

                if (wasSubscribed) {
                    audioPub.setSubscribed(false);
                    await wait(isSafari() ? 500 : 200);
                }

                if (wasSubscribed) {
                    audioPub.setSubscribed(true);
                    await wait(isSafari() ? 500 : 200);
                }

                if (wasEnabled !== undefined) {
                    audioPub.setEnabled(wasEnabled);
                    await wait(isSafari() ? 200 : 50);
                }
            }
        } catch (error) {
            meetingLogger.error('Failed to refresh tracks', error);
        } finally {
            setIsRefreshing(false);
        }
    };

    return (
        // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
        <div
            aria-label={ariaLabel}
            className={clsx(
                'participant-tile-body',
                'relative w-full h-full flex flex-nowrap items-center justify-center',
                viewSize === 'large' ? 'radius-normal' : 'radius-small'
            )}
            role="group"
        >
            <div
                className="absolute top-custom right-custom flex items-center justify-center gap-2 z-up"
                style={{
                    '--top-custom': `${POSITION_BY_SIZE[viewSize]}rem`,
                    '--right-custom': `${POSITION_BY_SIZE[viewSize]}rem`,
                }}
            >
                {!isLocalParticipant && showReloadTrackButton && !isExtraSmall && (
                    <button
                        className={clsx(
                            'participant-tile-refresh-button meet-see-through color-norm user-select-none flex items-center justify-center w-custom h-custom rounded-full border-none cursor-pointer',
                            isRefreshing && 'opacity-50 cursor-not-allowed'
                        )}
                        style={{
                            '--w-custom': AUDIO_ICON_SIZE[viewSize],
                            '--h-custom': AUDIO_ICON_SIZE[viewSize],
                        }}
                        onClick={handleRefreshTracks}
                        disabled={isRefreshing}
                        aria-label={c('Action').t`Refresh audio and video tracks`}
                        title={c('Info').t`Refresh audio and video tracks`}
                    >
                        <IcArrowsRotate
                            size={ICON_SIZE_BY_CIRCLE[INDICATOR_SIZE_BY_SIZE[viewSize]]}
                            className={clsx(isRefreshing && 'animate-spin')}
                        />
                    </button>
                )}
                <NetworkQualityIndicator
                    size={INDICATOR_SIZE_BY_SIZE[viewSize]}
                    participant={participant}
                    isVideoStalled={isVideoStalled}
                    indicatorSize={(2 / 3) * INDICATOR_SIZE_BY_SIZE[viewSize]}
                />
                <MicrophoneStatus
                    participant={participant}
                    isMicrophoneOn={isMicrophoneOn}
                    isSpeaking={isSpeaking}
                    viewSize={viewSize}
                />
            </div>

            {!isLocalParticipant && showReloadTrackButton && isExtraSmall && (
                <button
                    className={clsx(
                        'participant-tile-refresh-button meet-see-through color-norm absolute z-up user-select-none flex items-center justify-center w-custom h-custom rounded-full border-none cursor-pointer',
                        isRefreshing && 'opacity-50 cursor-not-allowed'
                    )}
                    style={{
                        '--w-custom': AUDIO_ICON_SIZE[viewSize],
                        '--h-custom': AUDIO_ICON_SIZE[viewSize],
                        bottom: `${POSITION_BY_SIZE[viewSize]}rem`,
                        right: `${POSITION_BY_SIZE[viewSize]}rem`,
                    }}
                    onClick={handleRefreshTracks}
                    disabled={isRefreshing}
                    aria-label={c('Action').t`Refresh audio and video tracks`}
                    title={c('Info').t`Refresh audio and video tracks`}
                >
                    <IcArrowsRotate
                        size={ICON_SIZE_BY_CIRCLE[INDICATOR_SIZE_BY_SIZE[viewSize]]}
                        className={clsx(isRefreshing && 'animate-spin')}
                    />
                </button>
            )}

            {!isPlaceholderOverVideo && speakerBorder}

            {shouldShowVideo && (
                <>
                    <div className="gradient-overlay absolute top-0 left-0 w-full h-full z-1" />
                    <VideoTrack
                        key={cameraPublication?.trackSid}
                        ref={videoRef}
                        className={clsx(
                            'participant-tile-body__video w-full h-full rounded-xl',
                            isVideoVertical && 'vertical-video'
                        )}
                        trackRef={cameraTrackRef}
                        manageSubscription={false}
                        muted={participant.isLocal}
                        style={{
                            transform:
                                isLocalParticipant &&
                                mirrorSelfView &&
                                !(isSafari() && isMobile()) &&
                                facingMode === 'user'
                                    ? 'scaleX(-1)'
                                    : undefined,
                        }}
                        autoPlay={true}
                        playsInline={true}
                    />
                    {isLocalParticipant && <BackgroundEffectInitializingOverlay viewSize={viewSize} />}
                </>
            )}
            {isPlaceholderShown && (
                // Over the video rather than replacing it: adaptiveStream pauses a track left without an element
                <div className={shouldShowVideo ? 'absolute inset-0 z-1' : 'w-full h-full'}>
                    <ParticipantPlaceholder
                        participantName={participantName}
                        viewSize={viewSize}
                        backgroundColor={backgroundColor}
                        profileColor={profileColor}
                        statusLabel={placeholderStatusLabel}
                    />
                </div>
            )}
            {isPlaceholderOverVideo && speakerBorder}
            <ParticipantTileReaction participantIdentity={participant.identity} position={POSITION_BY_SIZE[viewSize]} />
            <div
                aria-hidden="true"
                className={clsx(
                    'color-norm absolute left-custom bottom-custom participant-tile-name max-w-custom flex flex-nowrap items-center',
                    isExtraSmall ? 'text-xs' : viewSize !== 'large' && 'text-sm'
                )}
                style={{
                    '--left-custom': `${1.25 * POSITION_BY_SIZE[viewSize]}rem`,
                    '--bottom-custom': `${POSITION_BY_SIZE[viewSize]}rem`,
                    '--max-w-custom': '85%',
                }}
            >
                {!isSmallTile && (
                    <SecurityShield title={c('Info').t`End-to-end encryption is active for audio and video.`} />
                )}
                <span className="text-ellipsis">{participantName}</span>
            </div>
        </div>
    );
});

ParticipantTile.displayName = 'ParticipantTile';
