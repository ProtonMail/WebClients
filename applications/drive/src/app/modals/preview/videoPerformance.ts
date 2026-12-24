import type { PlaybackSample } from '@proton/drive/modules/videoPreview';

// Keep a short window of SDK reads. Their durations can overlap when Drive prefetches.
// Waiting for playback to consume already buffered media is not part of read throughput.
export function createVideoPerformance() {
    const reads: { start: number; end: number; bytes: number }[] = [];
    let slowestReadMs = 0;
    let demandReads = 0;
    let prefetchReads = 0;
    let sample: PlaybackSample | undefined;
    let sampledAt: number | undefined;

    function pageRead(bytes: number, start: number, speculative: boolean) {
        const end = performance.now();
        if (reads.length === 8) {
            reads.shift();
        }
        reads.push({ start, end, bytes });
        slowestReadMs = Math.max(slowestReadMs, Math.round(end - start));
        if (speculative) {
            prefetchReads++;
        } else {
            demandReads++;
        }
    }

    function throughput() {
        let until = 0;
        let activeMs = 0;
        let bytes = 0;
        for (const read of [...reads].sort((a, b) => a.start - b.start)) {
            activeMs += Math.max(0, read.end - Math.max(until, read.start));
            until = Math.max(until, read.end);
            bytes += read.bytes;
        }
        // Sub-millisecond cache hits don't provide a meaningful speed estimate.
        return activeMs >= 1 ? Math.round((bytes * 8) / activeMs / 100) / 10 : undefined;
    }

    function capture(value: PlaybackSample) {
        sample = value;
        sampledAt = performance.now();
    }

    function snapshot() {
        const last = reads.at(-1);
        return {
            demandReads,
            prefetchReads,
            slowestReadMs,
            lastReadMs: last && Math.round(last.end - last.start),
            readMbps: throughput(),
            sampleAgeMs: sampledAt === undefined ? undefined : Math.round(performance.now() - sampledAt),
            bufferMs: sample?.bufferMs,
            droppedFrames: sample?.droppedFrames,
            totalFrames: sample?.totalFrames,
            networkState: sample?.networkState,
            readyState: sample?.readyState,
        };
    }

    return {
        pageRead,
        capture,
        snapshot,
        display: () => ({ sample, readMbps: throughput() }),
    };
}
