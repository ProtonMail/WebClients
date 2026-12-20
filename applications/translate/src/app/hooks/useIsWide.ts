import { useSyncExternalStore } from 'react';

/** From this width on, the two panes of a mode are side by side. The stylesheets use the same width. */
const WIDE = '(min-width: 681px)';

/**
 * From this width on, a list of documents has room beside the two panes: narrower, they would be too narrow for a
 * page and its tools, and the list is the switcher above them instead.
 */
const ROOM_FOR_LIST = '(min-width: 1024px)';

const useMediaQuery = (query: string) =>
    useSyncExternalStore(
        (onChange) => {
            const list = window.matchMedia(query);
            list.addEventListener('change', onChange);
            return () => list.removeEventListener('change', onChange);
        },
        () => window.matchMedia(query).matches
    );

export const useIsWide = () => useMediaQuery(WIDE);

export const useHasRoomForList = () => useMediaQuery(ROOM_FOR_LIST);
