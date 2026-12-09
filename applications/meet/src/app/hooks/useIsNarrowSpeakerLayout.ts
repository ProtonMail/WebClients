import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import { useFlag } from '@proton/unleash/useFlag';

export const useIsNarrowSpeakerLayout = () => {
    const { viewportWidth } = useActiveBreakpoint();
    const isFloatingSelfViewTileEnabled = useFlag('MeetSpeakerLayoutFloatingSelfViewTile');

    return viewportWidth['<=small'] && isFloatingSelfViewTileEnabled;
};
