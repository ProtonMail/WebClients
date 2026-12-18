export type MediaRangeReader = (
    offset: number,
    length: number,
    signal?: AbortSignal
) => Promise<Uint8Array<ArrayBuffer>>;

export type SubtitleTrack = { number: number; name: string; language: string };

export type SubtitleScanStep = number | { packetTime: number } | { startTime: number; endTime: number; text: string };

export type SubtitleSource = {
    tracks: ReadonlyMap<number, SubtitleTrack>;
    scan(trackNumber: number, seekTime: number, signal: AbortSignal): AsyncGenerator<SubtitleScanStep>;
};

export const subtitleFailureCodes = ['subtitle_discovery', 'subtitle_scan'] as const;
export type SubtitleFailureCode = (typeof subtitleFailureCodes)[number];
