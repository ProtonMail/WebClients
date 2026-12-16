import { useRoomInfo } from '@livekit/components-react';
import { c } from 'ttag';

import { WHITEBOARD_DISABLED_METADATA_KEY } from '../../constants';
import { isRoomMetadataFlagSet } from '../../utils/isRoomMetadataFlagSet';

export const isWhiteboardDisabledInMetadata = (metadata: string | undefined) =>
    isRoomMetadataFlagSet(metadata, WHITEBOARD_DISABLED_METADATA_KEY);

export const getWhiteboardDisabledByHostReason = () => c('Info').t`The host turned off the whiteboard for this meeting`;

export const useWhiteboardAvailability = (): { isWhiteboardDisabled: boolean } => {
    const { metadata } = useRoomInfo();

    return { isWhiteboardDisabled: isWhiteboardDisabledInMetadata(metadata) };
};
