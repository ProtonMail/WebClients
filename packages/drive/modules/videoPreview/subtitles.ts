import type { MediaRangeReader, SubtitleScanStep, SubtitleSource, SubtitleTrack } from './subtitleSource';

type Element = { id: number; start: number; end: number };
type MatroskaSubtitleTrack = SubtitleTrack & { codec: string };

const EBML = 0x1a45dfa3;
const SEGMENT = 0x18538067;
const INFO = 0x1549a966;
const TRACKS = 0x1654ae6b;
const SEEK_HEAD = 0x114d9b74;
const CUES = 0x1c53bb6b;
const CLUSTER = 0x1f43b675;
const SIMPLE_BLOCK = 0xa3;
const BLOCK_GROUP = 0xa0;
const MAX_METADATA_BYTES = 4 * 1024 * 1024;
const MAX_CUE_BYTES = 65536;
const SWITCH_LOOK_BEHIND_SECONDS = 5;
const MAX_SEEK_SCAN_SECONDS = 30;
const decoder = new TextDecoder();

function invalid(): never {
    throw new Error('Invalid Matroska subtitles');
}

function width(first: number) {
    if (!first) {
        return invalid();
    }
    return Math.clz32(first) - 23;
}

function uint(bytes: Uint8Array<ArrayBuffer>) {
    if (bytes.length > 8) {
        return invalid();
    }
    let value = 0;
    for (const byte of bytes) {
        value = value * 256 + byte;
    }
    if (!Number.isSafeInteger(value)) {
        return invalid();
    }
    return value;
}

// Header bytes may be a short range from the file. start/end always use the parent's coordinate system.
function element(bytes: Uint8Array<ArrayBuffer>, offset: number, limit: number): Element {
    const idWidth = width(bytes[0]);
    if (idWidth > 4) {
        return invalid();
    }
    const sizeWidth = width(bytes[idWidth]);
    const headerSize = idWidth + sizeWidth;
    if (bytes.length < headerSize) {
        return invalid();
    }
    const id = uint(bytes.subarray(0, idWidth));
    const mask = (0x80 >> (sizeWidth - 1)) - 1;
    let size = bytes[idWidth] & mask;
    let unknown = size === mask;
    for (let i = idWidth + 1; i < headerSize; i++) {
        size = size * 256 + bytes[i];
        unknown = unknown && bytes[i] === 0xff;
    }
    if (unknown && id !== SEGMENT) {
        return invalid();
    }
    const start = offset + headerSize;
    const end = unknown ? limit : start + size;
    if (start > limit || !Number.isSafeInteger(end) || end > limit) {
        return invalid();
    }
    return { id, start, end };
}

function* children(bytes: Uint8Array<ArrayBuffer>) {
    let offset = 0;
    for (let count = 0; offset < bytes.length; count++) {
        if (count >= 100000) {
            return invalid();
        }
        const child = element(bytes.subarray(offset), offset, bytes.length);
        yield { id: child.id, data: bytes.subarray(child.start, child.end) };
        offset = child.end;
    }
}

function parseTracks(bytes: Uint8Array<ArrayBuffer>) {
    const tracks = new Map<number, MatroskaSubtitleTrack>();
    for (const entry of children(bytes)) {
        if (entry.id !== 0xae) {
            continue;
        }
        let number = 0;
        let type = 0;
        let codec = '';
        let name = '';
        let language = '';
        for (const { id, data } of children(entry.data)) {
            if (id === 0xd7) {
                number = uint(data);
            }
            if (id === 0x83) {
                type = uint(data);
            }
            if (id === 0x86 && data.length < 32) {
                codec = decoder.decode(data);
            }
            if (id === 0x536e) {
                name = decoder.decode(data.subarray(0, 256));
            }
            if (id === 0x22b59c) {
                language = decoder.decode(data.subarray(0, 64));
            }
        }
        if (
            number > 0 &&
            type === 0x11 &&
            ['S_TEXT/UTF8', 'S_TEXT/ASS', 'S_TEXT/SSA', 'D_WEBVTT/SUBTITLES', 'D_WEBVTT/CAPTIONS'].includes(codec)
        ) {
            tracks.set(number, { number, name, language, codec });
            if (tracks.size === 32) {
                break;
            }
        }
    }
    return tracks;
}

function parseSeekHead(bytes: Uint8Array<ArrayBuffer>) {
    const positions = new Map<number, number>();
    for (const seek of children(bytes)) {
        if (seek.id !== 0x4dbb) {
            continue;
        }
        let target = 0;
        let position: number | undefined;
        for (const { id, data } of children(seek.data)) {
            if (id === 0x53ab) {
                target = uint(data);
            }
            if (id === 0x53ac) {
                position = uint(data);
            }
        }
        if ((target === TRACKS || target === CUES || target === INFO) && position !== undefined) {
            positions.set(target, position);
        }
    }
    return positions;
}

function parseIndex(bytes: Uint8Array<ArrayBuffer>) {
    const entries: { time: number; position: number }[] = [];
    for (const point of children(bytes)) {
        if (point.id !== 0xbb) {
            continue;
        }
        let time: number | undefined;
        let position: number | undefined;
        for (const field of children(point.data)) {
            if (field.id === 0xb3) {
                time = uint(field.data);
            }
            if (field.id === 0xb7 && position === undefined) {
                for (const { id, data } of children(field.data)) {
                    if (id === 0xf1) {
                        position = uint(data);
                    }
                }
            }
        }
        if (time !== undefined && position !== undefined) {
            entries.push({ time, position });
        }
    }
    return entries;
}

export function parseAssText(data: Uint8Array<ArrayBuffer>): string {
    const raw = decoder.decode(data);
    let start = 0;
    for (let i = 0; i < 8; i++) {
        const comma = raw.indexOf(',', start);
        if (comma === -1) {
            return raw.trim();
        }
        start = comma + 1;
    }
    const parts: string[] = [];
    for (;;) {
        const open = raw.indexOf('{', start);
        if (open === -1) {
            break;
        }
        const close = raw.indexOf('}', open + 1);
        if (close === -1) {
            break;
        }
        parts.push(raw.slice(start, open));
        start = close + 1;
    }
    parts.push(raw.slice(start));
    return parts.join('').replace(/\\n/gi, '\n').trim();
}

function decodeCueText(codec: string, data: Uint8Array<ArrayBuffer>) {
    if (codec === 'S_TEXT/ASS' || codec === 'S_TEXT/SSA') {
        return parseAssText(data);
    }
    const raw = decoder.decode(data);
    if (codec.startsWith('D_WEBVTT/')) {
        // WebM writes the identifier and settings on two separate lines before the cue text.
        const settings = raw.indexOf('\n', raw.indexOf('\n') + 1);
        return settings < 0 ? '' : raw.slice(settings + 1).trim();
    }
    return raw.trim();
}

export async function openMkvSubtitles(read: MediaRangeReader, fileSize: number): Promise<SubtitleSource> {
    async function header(offset: number, limit: number, signal?: AbortSignal) {
        if (!Number.isSafeInteger(offset) || offset < 0 || offset >= limit) {
            return invalid();
        }
        return element(await read(offset, Math.min(12, limit - offset), signal), offset, limit);
    }
    async function payload(item: Element, max: number, signal?: AbortSignal) {
        const length = item.end - item.start;
        if (length > max) {
            return invalid();
        }
        const bytes = await read(item.start, length, signal);
        if (bytes.length !== length) {
            return invalid();
        }
        return bytes;
    }

    const ebml = await header(0, fileSize);
    if (ebml.id !== EBML) {
        return invalid();
    }
    const segment = await header(ebml.end, fileSize);
    if (segment.id !== SEGMENT) {
        return invalid();
    }
    let positions = new Map<number, number>();
    let tracksElement: Element | undefined;
    let infoElement: Element | undefined;
    let firstCluster = segment.start;
    let offset = segment.start;
    for (let i = 0; i < 32 && offset < segment.end; i++) {
        const item = await header(offset, segment.end);
        if (item.id === CLUSTER) {
            firstCluster = offset;
            break;
        }
        if (item.id === TRACKS) {
            tracksElement = item;
        }
        if (item.id === INFO) {
            infoElement = item;
        }
        if (item.id === SEEK_HEAD) {
            positions = parseSeekHead(await payload(item, MAX_METADATA_BYTES));
        }
        offset = item.end;
    }
    async function lookup(id: number) {
        const position = positions.get(id);
        if (position === undefined) {
            return;
        }
        const item = await header(segment.start + position, segment.end);
        if (item.id !== id) {
            return invalid();
        }
        return item;
    }
    tracksElement ??= await lookup(TRACKS);
    const tracks = tracksElement
        ? parseTracks(await payload(tracksElement, MAX_METADATA_BYTES))
        : new Map<number, MatroskaSubtitleTrack>();
    infoElement ??= await lookup(INFO);
    let secondsPerTick = 0.001;
    if (infoElement) {
        for (const { id, data } of children(await payload(infoElement, MAX_METADATA_BYTES))) {
            if (id === 0x2ad7b1) {
                secondsPerTick = uint(data) / 1e9;
            }
        }
        if (!secondsPerTick) {
            return invalid();
        }
    }
    async function loadIndex() {
        const cues = await lookup(CUES);
        return cues ? parseIndex(await payload(cues, MAX_METADATA_BYTES)) : [];
    }
    let index: ReturnType<typeof loadIndex> | undefined;

    const visitedClusters = new Map<number, number>();

    // Each yield bounds the work of one playback update, even without an index or advancing timestamps.
    async function* scan(trackNumber: number, seekTime: number, signal: AbortSignal): AsyncGenerator<SubtitleScanStep> {
        const track = tracks.get(trackNumber);
        if (!track) {
            return;
        }
        let pos = firstCluster;
        let anchorTime = 0;
        let lookBehindPosition = firstCluster;
        let lookBehindTime = 0;
        const lookBehindTarget = Math.max(0, seekTime - SWITCH_LOOK_BEHIND_SECONDS);
        let nextTime = Infinity;
        let nextPosition: number | undefined;
        const consider = (time: number, position: number) => {
            if (time <= lookBehindTarget && time >= lookBehindTime) {
                lookBehindTime = time;
                lookBehindPosition = position;
            }
            if (time <= seekTime && time >= anchorTime) {
                anchorTime = time;
                pos = position;
            } else if (time > seekTime && time < nextTime) {
                nextTime = time;
                nextPosition = position;
            }
        };
        visitedClusters.forEach((position, time) => consider(time, position));
        if (seekTime > 0 && positions.has(CUES)) {
            index ??= loadIndex().catch(() => []);
            for (const entry of await index) {
                if (entry.position < segment.end - segment.start) {
                    consider(entry.time * secondsPerTick, segment.start + entry.position);
                }
            }
        }
        // Avoid downloading minutes of earlier packets. With a sparse index we can still
        // resume captions at the next indexed cluster as the playhead reaches it.
        if (seekTime - lookBehindTime <= MAX_SEEK_SCAN_SECONDS) {
            // A cue can still be active after a later video cluster starts.
            pos = lookBehindPosition;
        } else if (seekTime - anchorTime > MAX_SEEK_SCAN_SECONDS) {
            if (nextPosition === undefined) {
                return;
            }
            pos = nextPosition;
            yield nextTime;
        }
        while (pos < segment.end && !signal.aborted) {
            const clusterOffset = pos;
            const cluster = await header(pos, segment.end, signal);
            pos = cluster.end;
            yield 0;
            if (cluster.id !== CLUSTER) {
                continue;
            }
            let timestamp = 0;
            let childPos = cluster.start;
            while (childPos < cluster.end && !signal.aborted) {
                const item = await header(childPos, cluster.end, signal);
                childPos = item.end;
                if (item.id === 0xe7) {
                    timestamp = uint(await payload(item, 8, signal));
                    visitedClusters.set(timestamp * secondsPerTick, clusterOffset);
                    if (visitedClusters.size > 1024) {
                        const oldest = visitedClusters.keys().next();
                        if (!oldest.done) {
                            visitedClusters.delete(oldest.value);
                        }
                    }
                }
                yield timestamp * secondsPerTick;
                let block: Element | undefined;
                let duration = 0;
                if (item.id === SIMPLE_BLOCK) {
                    block = item;
                }
                if (item.id === BLOCK_GROUP) {
                    let fieldPos = item.start;
                    for (let i = 0; fieldPos < item.end; i++) {
                        if (i >= 64 || signal.aborted) {
                            return;
                        }
                        const field = await header(fieldPos, item.end, signal);
                        if (field.id === 0xa1) {
                            block = field;
                        }
                        if (field.id === 0x9b) {
                            duration = uint(await payload(field, 8, signal));
                        }
                        fieldPos = field.end;
                    }
                }
                if (!block || signal.aborted) {
                    continue;
                }
                const prefix = await read(block.start, Math.min(11, block.end - block.start), signal);
                const w = width(prefix[0]);
                if (prefix.length < w + 3) {
                    return invalid();
                }
                let number = prefix[0] & ((0x80 >> (w - 1)) - 1);
                for (let i = 1; i < w; i++) {
                    number = number * 256 + prefix[i];
                }
                const relative = new DataView(prefix.buffer, prefix.byteOffset, prefix.byteLength).getInt16(w);
                const startTime = (timestamp + relative) * secondsPerTick;
                const endTime = startTime + (duration ? duration * secondsPerTick : 5);
                const textStart = block.start + w + 3;
                if (
                    signal.aborted ||
                    number !== track.number ||
                    prefix[w + 2] & 6 ||
                    endTime <= seekTime ||
                    block.end - textStart > MAX_CUE_BYTES
                ) {
                    yield { packetTime: startTime };
                    continue;
                }
                // Other tracks can run ahead within an interleaved cluster.
                // Only this track's timestamps should advance the subtitle horizon.
                yield startTime;
                if (signal.aborted) {
                    return;
                }
                const data = await payload({ ...block, start: textStart }, MAX_CUE_BYTES, signal);
                yield {
                    startTime: Math.max(0, startTime),
                    endTime,
                    text: decodeCueText(track.codec, data),
                };
            }
        }
    }
    return { tracks, scan };
}
