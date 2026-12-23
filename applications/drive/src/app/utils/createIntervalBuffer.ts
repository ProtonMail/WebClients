const FLUSH_INTERVAL_MS = 30;

/**
 * Accumulates items and flushes them at most `FLUSH_INTERVAL_MS` after the first one waiting.
 * Unlike createDebouncedBuffer, a steady stream of items can't postpone the flush.
 * Once `signal` is aborted, waiting and new items are dropped.
 */
export const createIntervalBuffer = <T>(flush: (items: T[]) => void, signal?: AbortSignal) => {
    const buffer: T[] = [];
    let flushTimer: ReturnType<typeof setTimeout> | undefined;

    const drain = () => {
        clearTimeout(flushTimer);
        flushTimer = undefined;
        const items = buffer.splice(0);
        if (items.length > 0 && !signal?.aborted) {
            flush(items);
        }
    };

    return {
        push: (item: T) => {
            buffer.push(item);
            flushTimer ??= setTimeout(drain, FLUSH_INTERVAL_MS);
        },
        drain,
    };
};
