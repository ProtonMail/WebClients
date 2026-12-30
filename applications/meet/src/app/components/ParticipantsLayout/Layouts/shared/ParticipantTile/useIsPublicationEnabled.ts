import { useEffect, useState } from 'react';

import type { TrackPublication } from 'livekit-client';

const READ_INTERVAL_MS = 1_000;

/**
 * Reads `publication.isEnabled`, and while `isActive` reads it again every second: LiveKit fires no public event when
 * `setEnabled` changes it, so a tile would otherwise keep the value of its last render, such as the one on returning to
 * the tab, before the subscription manager re-enables the videos.
 */
export const useIsPublicationEnabled = (publication: TrackPublication | undefined, isActive: boolean) => {
    // Only there to re-render when the value changes
    const [, setLastRead] = useState<boolean>();

    useEffect(() => {
        if (!publication || !isActive) {
            return;
        }

        const read = () => setLastRead(publication.isEnabled);
        read();
        const interval = setInterval(read, READ_INTERVAL_MS);
        return () => clearInterval(interval);
    }, [publication, isActive]);

    return !!publication?.isEnabled;
};
