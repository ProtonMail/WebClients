import { useRoomInfo } from '@livekit/components-react';

import { CAPTIONS_DISABLED_METADATA_KEY } from '../../constants';
import { isRoomMetadataFlagSet } from '../../utils/isRoomMetadataFlagSet';

export const useCaptionsAvailability = (): { isCaptionsDisabled: boolean } => {
    const { metadata } = useRoomInfo();

    return { isCaptionsDisabled: isRoomMetadataFlagSet(metadata, CAPTIONS_DISABLED_METADATA_KEY) };
};
