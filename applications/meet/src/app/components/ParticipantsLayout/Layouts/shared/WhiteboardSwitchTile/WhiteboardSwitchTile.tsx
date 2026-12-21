import { c } from 'ttag';

import { IcMeetScreenShare } from '@proton/icons/icons/IcMeetScreenShare';
import { IcMeetWhiteboard } from '@proton/icons/icons/IcMeetWhiteboard';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import type { SwitchTileSource } from '@proton/meet/store/slices/layoutSlice';
import { SpotlightSources, setSpotlightSource } from '@proton/meet/store/slices/layoutSlice';
import {
    selectIsLocalScreenShare,
    selectIsLocalScreenSharePreviewHidden,
    selectScreenSharingParticipantName,
} from '@proton/meet/store/slices/screenShareStatusSlice';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';

import { useScreenShareLabel } from '../../../../../hooks/screenShare/useScreenShareLabel';
import { useScreenShareVideo } from '../../../../../hooks/screenShare/useScreenShareVideo';

import '../ParticipantTile/ParticipantTile.scss';
import './WhiteboardSwitchTile.scss';

const PresentationPreview = () => {
    const videoRef = useScreenShareVideo();
    const infiniteMirrorFix = useFlag('MeetInfiniteMirrorFix');
    const isLocalPreviewHidden = useMeetSelector(selectIsLocalScreenSharePreviewHidden);
    const isPreviewHidden = infiniteMirrorFix && isLocalPreviewHidden;

    return (
        <>
            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
            <video
                ref={videoRef}
                className={clsx('w-full h-full object-contain', isPreviewHidden ? 'hidden' : 'block')}
                playsInline
            />
            {isPreviewHidden ? <IcMeetScreenShare size={5} /> : <span className="gradient-overlay absolute inset-0" />}
        </>
    );
};

const WhiteboardPreview = () => (
    <span
        className="whiteboard-switch-tile__icon flex items-center justify-center rounded-full w-custom h-custom"
        style={{ '--w-custom': '2.5rem', '--h-custom': '2.5rem' }}
    >
        <IcMeetWhiteboard size={5} />
    </span>
);

export const WhiteboardSwitchTile = ({ source }: { source: SwitchTileSource }) => {
    const dispatch = useMeetDispatch();
    const presenterName = useMeetSelector(selectScreenSharingParticipantName);
    const isLocalScreenShare = useMeetSelector(selectIsLocalScreenShare);
    const screenShareLabel = useScreenShareLabel();

    const showsPresentation = source === SpotlightSources.ScreenShare;

    const getAccessibleName = () => {
        if (!showsPresentation) {
            return c('Action').t`View whiteboard`;
        }

        if (isLocalScreenShare) {
            return c('Action').t`View your presentation`;
        }

        return presenterName
            ? // translator: screen reader name of the tile that puts someone's screen share on stage, ${presenterName} is their display name, e.g. "View Marina Norbert’s presentation"
              c('Action').t`View ${presenterName}’s presentation`
            : c('Action').t`View the presentation`;
    };

    return (
        <button
            type="button"
            aria-label={getAccessibleName()}
            className={clsx(
                'whiteboard-switch-tile relative w-full h-full flex items-center justify-center p-0 border-none overflow-hidden radius-small color-norm',
                showsPresentation ? 'bg-strong' : 'whiteboard-switch-tile--whiteboard'
            )}
            onClick={() => dispatch(setSpotlightSource(source))}
        >
            {showsPresentation ? <PresentationPreview /> : <WhiteboardPreview />}
            <span
                className="whiteboard-switch-tile__view absolute top-custom right-custom flex items-center h-custom px-3 rounded-full text-semibold"
                style={{ '--top-custom': '1rem', '--right-custom': '1rem', '--h-custom': '1.75rem' }}
            >
                {c('Action').t`View`}
            </span>{' '}
            <span
                className="absolute left-custom bottom-custom max-w-custom text-sm text-ellipsis"
                style={{ '--left-custom': '1rem', '--bottom-custom': '1rem', '--max-w-custom': '85%' }}
            >
                {showsPresentation ? screenShareLabel : c('Label').t`Whiteboard`}
            </span>
        </button>
    );
};
