import { useScreenShareLabel } from '../../../../hooks/screenShare/useScreenShareLabel';
import { ScreenShareView } from './ScreenShareView';

import './ParticipantTile/ParticipantTile.scss';

export const ScreenShareTile = () => {
    const screenShareLabel = useScreenShareLabel();

    return (
        // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
        <div
            aria-label={screenShareLabel}
            className="screen-share-tile relative bg-strong rounded overflow-hidden w-full h-full"
            role="group"
        >
            <ScreenShareView isCompact />
        </div>
    );
};
