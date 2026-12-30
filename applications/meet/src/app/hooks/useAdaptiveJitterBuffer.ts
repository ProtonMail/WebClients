import { useEffect } from 'react';

import { useRoomContext } from '@livekit/components-react';

import { useFlag } from '@proton/unleash/useFlag';

import { createAdaptiveJitterBuffer, supportsJitterBufferTarget } from '../utils/networkLoad/adaptiveJitterBuffer';

export const useAdaptiveJitterBuffer = () => {
    const room = useRoomContext();
    const isEnabled = useFlag('MeetAdaptiveJitterBuffer');

    useEffect(() => {
        if (!isEnabled || !supportsJitterBufferTarget()) {
            return;
        }

        const jitterBuffer = createAdaptiveJitterBuffer(room);
        return () => jitterBuffer.stop();
    }, [room, isEnabled]);
};
