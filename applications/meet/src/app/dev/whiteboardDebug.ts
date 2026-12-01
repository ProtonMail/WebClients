import type { WhiteboardDebugState } from '@proton/meet/whiteboard/types';

import { getWhiteboardSession } from '../hooks/whiteboard/whiteboardSession';

interface MeetWhiteboardDebug {
    getState: () => WhiteboardDebugState | null;
}

declare global {
    interface Window {
        meetWhiteboardDebug?: MeetWhiteboardDebug;
    }
}

export const exposeWhiteboardDebug = () => {
    if (process.env.NODE_ENV === 'production') {
        return;
    }

    window.meetWhiteboardDebug ??= {
        getState: () => getWhiteboardSession()?.sync.getDebugState() ?? null,
    };
};
