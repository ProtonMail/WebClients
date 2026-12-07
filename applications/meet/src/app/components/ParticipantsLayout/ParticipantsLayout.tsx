import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import { useMeetSelector } from '@proton/meet/store/hooks';
import {
    ParticipantsLayouts,
    SpotlightSources,
    selectIsWhiteboardShown,
    selectParticipantsLayout,
    selectSpotlightSource,
} from '@proton/meet/store/slices/layoutSlice';
import { selectIsScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';
import { selectIsSideBarOpen } from '@proton/meet/store/slices/uiStateSlice';

import { useIsLargerThanMd } from '../../hooks/useIsLargerThanMd';
import { WhiteboardLayout } from '../Whiteboard/WhiteboardLayout';
import { ParticipantGalleryLayout } from './Layouts/ParticipantGalleryLayout';
import { ShareScreenLayout } from './Layouts/ShareScreenLayout';
import { SpeakerLayout } from './Layouts/SpeakerLayout';
import { ParticipantSidebar } from './Layouts/shared/ParticipantSidebar/ParticipantSidebar';

export const ParticipantsLayout = () => {
    const isLargerThanMd = useIsLargerThanMd();
    const { viewportWidth } = useActiveBreakpoint();
    const isAtLeastMedium = !viewportWidth['<=small'];

    const isSideBarOpen = useMeetSelector(selectIsSideBarOpen);
    const isScreenShare = useMeetSelector(selectIsScreenShare);
    const participantsLayout = useMeetSelector(selectParticipantsLayout);
    const spotlightSource = useMeetSelector(selectSpotlightSource);
    const isWhiteboardShown = useMeetSelector(selectIsWhiteboardShown);

    if (participantsLayout === ParticipantsLayouts.Gallery) {
        return (
            (isLargerThanMd || !isSideBarOpen) && (
                <div className="h-full shrink-0" style={{ flexGrow: 8, flexBasis: 0 }}>
                    <ParticipantGalleryLayout />
                </div>
            )
        );
    }

    const getStage = () => {
        if (isWhiteboardShown) {
            return <WhiteboardLayout />;
        }

        return spotlightSource === SpotlightSources.ScreenShare && isScreenShare ? (
            <ShareScreenLayout />
        ) : (
            <SpeakerLayout />
        );
    };

    return (
        <>
            {getStage()}
            {isAtLeastMedium && <ParticipantSidebar />}
        </>
    );
};
