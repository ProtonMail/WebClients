/**
 * Accumulates items and flushes them at most `intervalMs` after the first one waiting.
 * Unlike createDebouncedBuffer, a steady stream of items can't postpone the flush.
 */
export const createIntervalBuffer = <T>(flush: (items: T[]) => void, intervalMs: number) => {
    const buffer: T[] = [];
    let flushTimer: ReturnType<typeof setTimeout> | undefined;

    const drain = () => {
        clearTimeout(flushTimer);
        flushTimer = undefined;
        if (buffer.length > 0) {
            flush(buffer.splice(0));
        }
    };

    return {
        push: (item: T) => {
            buffer.push(item);
            flushTimer ??= setTimeout(drain, intervalMs);
        },
        drain,
    };
};
