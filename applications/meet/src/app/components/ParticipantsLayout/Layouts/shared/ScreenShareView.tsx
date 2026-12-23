import { useState } from 'react';

import { useRoomContext } from '@livekit/components-react';
import { RemoteTrackPublication } from 'livekit-client';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcArrowsRotate } from '@proton/icons/icons/IcArrowsRotate';
import { IcMeetScreenShare } from '@proton/icons/icons/IcMeetScreenShare';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import {
    selectCanToggleLocalScreenSharePreview,
    selectIsLocalScreenShare,
    selectIsLocalScreenSharePreviewHidden,
    toggleLocalScreenSharePreview,
} from '@proton/meet/store/slices/screenShareStatusSlice';
import { meetingLogger } from '@proton/meet/utils/meetingLogger';
import { isSafari } from '@proton/shared/lib/helpers/browser';
import { wait } from '@proton/shared/lib/helpers/promise';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';

import { SecurityShield } from '../../../../atoms/SecurityShield/SecurityShield';
import { useMeetContext } from '../../../../contexts/MeetContext';
import { useScreenShareLabel } from '../../../../hooks/screenShare/useScreenShareLabel';
import { useScreenShareVideo } from '../../../../hooks/screenShare/useScreenShareVideo';
import { findScreenShare } from '../../../../utils/findScreenShare';
import { focusMeetingControlsToolbar } from '../../../../utils/focusMeetingControlsToolbar';

import './ScreenShareView.scss';

export const ScreenShareView = ({ isCompact = false }: { isCompact?: boolean }) => {
    const showReloadTrackButton = useFlag('MeetShowReloadTrackButton');
    const infiniteMirrorFix = useFlag('MeetInfiniteMirrorFix');

    const room = useRoomContext();

    const videoRef = useScreenShareVideo();

    const screenShareLabel = useScreenShareLabel();

    const [isRefreshingScreenShare, setIsRefreshingScreenShare] = useState(false);

    const dispatch = useMeetDispatch();
    const { stopScreenShare } = useMeetContext();
    const isLocalScreenShare = useMeetSelector(selectIsLocalScreenShare);
    const canTogglePreview = useMeetSelector(selectCanToggleLocalScreenSharePreview);
    const isLocalPreviewHidden = useMeetSelector(selectIsLocalScreenSharePreviewHidden);
    const isPreviewHidden = infiniteMirrorFix && isLocalPreviewHidden;
    const buttonSize = isCompact ? 'small' : 'medium';

    const handleRefreshScreenShareTrack = async () => {
        const publication = findScreenShare(room)?.publication;

        if (isRefreshingScreenShare || !(publication instanceof RemoteTrackPublication)) {
            return;
        }

        setIsRefreshingScreenShare(true);
        try {
            const wasEnabled = publication.isEnabled;

            if (publication.isSubscribed) {
                publication.setSubscribed(false);
                await wait(isSafari() ? 500 : 200);
                publication.setSubscribed(true);
                await wait(isSafari() ? 500 : 200);
            }

            publication.setEnabled(wasEnabled);
            await wait(isSafari() ? 200 : 50);
        } catch (error) {
            meetingLogger.error('Failed to refresh screen share track', error);
        } finally {
            setIsRefreshingScreenShare(false);
        }
    };

    return (
        <div className={clsx('w-full h-full relative', isPreviewHidden && 'screen-share-preview bg-norm')}>
            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
            <video
                ref={videoRef}
                className={clsx(
                    'screen-share-video block w-full h-full object-contain',
                    isPreviewHidden && 'pointer-events-none'
                )}
                aria-hidden={isPreviewHidden || undefined}
                playsInline
            />
            {infiniteMirrorFix && canTogglePreview && (
                <div
                    className={clsx(
                        'absolute',
                        isPreviewHidden &&
                            'inset-0 flex flex-column flex-nowrap items-center justify-center gap-2 text-center px-1',
                        isCompact && !isPreviewHidden && 'bottom-0 w-full flex justify-center pb-1',
                        !isCompact && !isPreviewHidden && 'top-0 right-0 m-2'
                    )}
                >
                    {isPreviewHidden && (
                        <>
                            <IcMeetScreenShare size={8} className="screen-share-preview-icon" aria-hidden="true" />
                            <span className="screen-share-preview-medium text-xl text-semibold text-wrap-balance">
                                {c('Info').t`You’re sharing your screen`}
                            </span>
                            <span
                                className="screen-share-preview-large max-w-custom text-wrap-balance"
                                style={{ '--max-w-custom': '28rem' }}
                            >
                                {c('Info')
                                    .t`Others can already see your screen. Showing your preview may create an infinite mirror effect.`}
                            </span>
                        </>
                    )}
                    <div className="flex justify-center gap-2">
                        <Button
                            className={isPreviewHidden ? 'primary' : 'secondary'}
                            size={buttonSize}
                            onClick={() => dispatch(toggleLocalScreenSharePreview())}
                        >
                            {isPreviewHidden ? (
                                <>
                                    <span className="screen-share-preview-short">{c('Action').t`Show preview`}</span>
                                    <span className="screen-share-preview-medium">{c('Action')
                                        .t`Show preview anyway`}</span>
                                </>
                            ) : (
                                c('Action').t`Hide preview`
                            )}
                        </Button>
                        {isPreviewHidden && (
                            <Button
                                className="screen-share-preview-large secondary"
                                size={buttonSize}
                                onClick={() => {
                                    focusMeetingControlsToolbar();
                                    stopScreenShare();
                                }}
                            >
                                {c('Action').t`Stop sharing`}
                            </Button>
                        )}
                    </div>
                </div>
            )}
            {!isCompact && (
                <div
                    aria-live="polite"
                    aria-atomic="true"
                    className="screen-share-label absolute bottom-custom left-custom flex items-center rounded-full py-1.5 px-3 text-rg color-norm"
                    style={{ '--bottom-custom': '1rem', '--left-custom': '1rem' }}
                >
                    <SecurityShield
                        title={c('Info').t`End-to-end encryption is active for screen share`}
                        size={3}
                        tooltipPlacement="top-start"
                    />
                    {screenShareLabel}
                </div>
            )}
            {!isLocalScreenShare && showReloadTrackButton && (
                <button
                    className={clsx(
                        'absolute user-select-none flex items-center justify-center w-custom h-custom bg-weak rounded-full border-none cursor-pointer transition-opacity',
                        isRefreshingScreenShare ? 'opacity-50 cursor-not-allowed' : 'opacity-80 hover:opacity-100'
                    )}
                    style={{
                        '--w-custom': isCompact ? '1.5rem' : '2rem',
                        '--h-custom': isCompact ? '1.5rem' : '2rem',
                        bottom: isCompact ? '0.5rem' : '1rem',
                        right: isCompact ? '0.5rem' : '1rem',
                        zIndex: 2,
                    }}
                    onClick={handleRefreshScreenShareTrack}
                    disabled={isRefreshingScreenShare}
                    aria-label={c('Action').t`Refresh screen share track`}
                    title={c('Info').t`Refresh screen share track`}
                >
                    <IcArrowsRotate
                        size={isCompact ? 3 : 4}
                        className={clsx(isRefreshingScreenShare && 'animate-spin')}
                    />
                </button>
            )}
        </div>
    );
};
