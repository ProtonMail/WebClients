import { c } from 'ttag';

import { IcMeetLayoutGallery } from '@proton/icons/icons/IcMeetLayoutGallery';
import { IcMeetLayoutScreenShare } from '@proton/icons/icons/IcMeetLayoutScreenShare';
import { IcMeetLayoutSpeaker } from '@proton/icons/icons/IcMeetLayoutSpeaker';
import { IcMeetWhiteboard } from '@proton/icons/icons/IcMeetWhiteboard';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import {
    ParticipantsLayouts,
    SpotlightSources,
    selectIsWhiteboardShown,
    selectParticipantsLayout,
    selectSpotlightSource,
    setParticipantsLayout,
    setSpotlightSource,
} from '@proton/meet/store/slices/layoutSlice';
import { selectTotalParticipantCount } from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { selectIsScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';
import { selectIsWhiteboardOpen } from '@proton/meet/store/slices/whiteboardSlice';

export const useLayoutOptions = () => {
    const dispatch = useMeetDispatch();

    const participantsLayout = useMeetSelector(selectParticipantsLayout);
    const spotlightSource = useMeetSelector(selectSpotlightSource);
    const isScreenShare = useMeetSelector(selectIsScreenShare);
    const isWhiteboardOpen = useMeetSelector(selectIsWhiteboardOpen);
    const isWhiteboardShown = useMeetSelector(selectIsWhiteboardShown);
    const totalParticipantCount = useMeetSelector(selectTotalParticipantCount);

    const hasOtherParticipants = totalParticipantCount > 1;

    const isShowingScreenShare =
        participantsLayout === ParticipantsLayouts.Speaker &&
        spotlightSource === SpotlightSources.ScreenShare &&
        isScreenShare;

    const options = [
        {
            key: 'gallery',
            label: c('Action').t`Gallery`,
            Icon: IcMeetLayoutGallery,
            isSelected: participantsLayout === ParticipantsLayouts.Gallery,
            onSelect: () => dispatch(setParticipantsLayout(ParticipantsLayouts.Gallery)),
        },
        ...(hasOtherParticipants
            ? [
                  {
                      key: 'speaker',
                      label: c('Action').t`Speaker`,
                      Icon: IcMeetLayoutSpeaker,
                      isSelected:
                          participantsLayout === ParticipantsLayouts.Speaker &&
                          !isShowingScreenShare &&
                          !isWhiteboardShown,
                      onSelect: () => dispatch(setSpotlightSource(SpotlightSources.ActiveSpeaker)),
                  },
              ]
            : []),
        ...(isScreenShare
            ? [
                  {
                      key: 'screen-share',
                      label: c('Action').t`Screen share`,
                      Icon: IcMeetLayoutScreenShare,
                      isSelected: isShowingScreenShare,
                      onSelect: () => dispatch(setSpotlightSource(SpotlightSources.ScreenShare)),
                  },
              ]
            : []),
        ...(isWhiteboardOpen
            ? [
                  {
                      key: 'whiteboard',
                      label: c('Action').t`Whiteboard`,
                      Icon: IcMeetWhiteboard,
                      isSelected: isWhiteboardShown,
                      onSelect: () => dispatch(setSpotlightSource(SpotlightSources.Whiteboard)),
                  },
              ]
            : []),
    ];

    return { options, selectedOption: options.find((option) => option.isSelected) ?? options[0] };
};

export type LayoutOptionsState = ReturnType<typeof useLayoutOptions>;
export type LayoutOption = LayoutOptionsState['options'][number];
