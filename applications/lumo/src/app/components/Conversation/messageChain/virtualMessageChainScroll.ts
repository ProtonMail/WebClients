import type { Range, VirtualItem, Virtualizer } from '@tanstack/react-virtual';
import { defaultRangeExtractor } from '@tanstack/react-virtual';

/* Keep this many viewport heights of message rows mounted on either side. */
export const OFFSCREEN_VIEWPORTS = 4;
/* Cap the idle lookahead on both sides so a pause doesn't measure the whole transcript. */
export const MEASUREMENT_VIEWPORTS = 8;

/* A single user scroll update of at least this many pixels can trigger offscreen placeholders. */
const FAST_SCROLL_DISTANCE = 80;

type AnchorGeometry = Pick<
    Virtualizer<HTMLDivElement, Element>,
    'scrollOffset' | 'scrollAdjustments' | 'scrollRect' | 'itemSizeCache'
> & { options: { count: number } };

export type NearbyBounds = { start: number; end: number };

/** Merge the visible range, nearby rows, and rows with live state into one ordered mount list. */
export function getMountedMessageIndexes(
    range: Range,
    nearbyBounds: NearbyBounds | undefined,
    retainedIndexes: readonly (number | undefined)[],
    isGenerating: boolean
) {
    const indexes = new Set(defaultRangeExtractor(range));
    if (nearbyBounds) {
        for (let index = nearbyBounds.start; index <= nearbyBounds.end && index < range.count; index++) {
            indexes.add(index);
        }
    }
    for (const index of retainedIndexes) {
        if (index !== undefined) indexes.add(index);
    }
    // The streaming reply needs its renderer even while the reader is in history.
    if (isGenerating && range.count > 0) indexes.add(range.count - 1);
    return [...indexes].sort((left, right) => left - right);
}

/** Measure the nearby distance from both visible edges, clipping the upper edge at the start of the transcript. */
export function getNearbyOffsets(offset: number, viewportHeight: number) {
    return {
        start: Math.max(0, offset - viewportHeight * OFFSCREEN_VIEWPORTS),
        end: offset + viewportHeight * (OFFSCREEN_VIEWPORTS + 1),
    };
}

/** Ignore small scroll steps so nearby rows stay mounted during normal reading. */
export function isFastScrollJump(distance: number) {
    return distance >= FAST_SCROLL_DISTANCE;
}

/** Keep text below a height change stable while letting the reader stay inside an already measured row. */
export function shouldAdjustForRowResize(
    item: Pick<VirtualItem, 'start' | 'end' | 'index' | 'key'>,
    _delta: number,
    { scrollOffset, scrollAdjustments, scrollRect, options, itemSizeCache }: AnchorGeometry
) {
    const top = (scrollOffset ?? 0) + scrollAdjustments;
    if (item.end <= top) return true;

    // The next visible row is the stable reference when an estimate straddles the top edge.
    return (
        item.start < top &&
        item.end < top + (scrollRect?.height ?? 0) &&
        item.index + 1 < options.count &&
        !itemSizeCache.has(item.key)
    );
}
