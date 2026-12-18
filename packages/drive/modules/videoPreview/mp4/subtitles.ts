import type { MediaRangeReader, SubtitleScanStep, SubtitleSource, SubtitleTrack } from '../subtitleSource';
import { type IndexedCue, indexSamples } from './sampleTable';

const MAX_METADATA_BYTES = 4 * 1024 * 1024;
const MAX_TOP_LEVEL_BOXES = 64;
const MAX_CHAPTER_REFERENCES = 4096;
const MAX_TRACKS = 32;
const TEXT_SAMPLE_TYPES = new Set(['text', 'tx3g']);
const MAX_SAMPLES = 100_000;
const decoder = new TextDecoder();

type Edit = { segmentDuration: number; mediaTime: number };

export function getTrackOffset(track: { edits: Iterable<Edit>; timescale: number }, movieTimescale: number) {
    let offset = 0;
    for (const edit of track.edits) {
        if (edit.mediaTime >= 0) {
            return offset - edit.mediaTime / track.timescale;
        }
        offset += edit.segmentDuration / movieTimescale;
    }
    return offset;
}

function readBox(view: DataView, offset: number, end: number) {
    if (end - offset < 8 || view.byteLength - offset < 8) {
        throw new Error('Incomplete MP4 box header');
    }
    const type = String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + offset + 4, 4));
    const smallSize = view.getUint32(offset);
    const headerSize = smallSize === 1 ? 16 : 8;
    if (headerSize > end - offset || headerSize > view.byteLength - offset) {
        throw new Error('Incomplete extended MP4 box header');
    }
    const size = smallSize === 1 ? Number(view.getBigUint64(offset + 8)) : smallSize || end - offset;
    if (!Number.isSafeInteger(size) || size < headerSize || size > end - offset) {
        throw new Error('Invalid MP4 box size');
    }
    return { type, size, dataStart: offset + headerSize };
}

// Scope each DataView to a single payload, so a truncated field can never
// consume bytes from the next box, even when the enclosing movie is intact.
function* children(parent: DataView) {
    let offset = 0;
    while (offset < parent.byteLength) {
        const { type, size, dataStart } = readBox(parent, offset, parent.byteLength);
        offset += size;
        yield { type, data: new DataView(parent.buffer, parent.byteOffset + dataStart, offset - dataStart) };
    }
}

function child(parent: DataView | undefined, type: string) {
    if (parent) {
        for (const box of children(parent)) {
            if (box.type === type) {
                return box.data;
            }
        }
    }
}

async function readMovieMetadata(read: MediaRangeReader, size: number) {
    let offset = 0;
    for (let count = 0; count < MAX_TOP_LEVEL_BOXES && offset < size; count++) {
        const bytes = await read(offset, Math.min(16, size - offset), undefined);
        const box = readBox(new DataView(bytes.buffer, bytes.byteOffset, bytes.length), 0, size - offset);
        if (box.type === 'moov') {
            if (box.size > MAX_METADATA_BYTES) {
                return;
            }
            const movie = await read(offset, box.size);
            if (movie.length !== box.size) {
                throw new Error('Incomplete MP4 movie');
            }
            return new DataView(movie.buffer, movie.byteOffset + box.dataStart, movie.length - box.dataStart);
        }
        offset += box.size;
    }
}

// Version 1 widens both timestamps before the timescale or track ID.
function headerField(header: DataView) {
    const version = header.getUint8(0);
    const value = header.getUint32(version === 1 ? 20 : 12);
    if (version > 1 || !value) {
        throw new Error('Invalid MP4 header');
    }
    return value;
}

function* edits(track: DataView) {
    const list = child(child(track, 'edts'), 'elst');
    if (!list) {
        return;
    }
    const version = list.getUint8(0);
    const count = list.getUint32(4);
    const width = version === 1 ? 20 : 12;
    if (version > 1 || count > MAX_SAMPLES || list.byteLength !== 8 + count * width) {
        throw new Error('Invalid MP4 edit list');
    }
    for (let i = 0; i < count; i++) {
        const offset = 8 + i * width;
        const segmentDuration = version ? Number(list.getBigUint64(offset)) : list.getUint32(offset);
        const mediaTime = version ? Number(list.getBigInt64(offset + 8)) : list.getInt32(offset + 4);
        if (!Number.isSafeInteger(segmentDuration) || !Number.isSafeInteger(mediaTime) || mediaTime < -1) {
            throw new Error('Invalid MP4 edit time');
        }
        yield { segmentDuration: segmentDuration, mediaTime: mediaTime };
    }
}

function trackLanguage(mediaHeader: DataView) {
    const packed = mediaHeader.getUint16(mediaHeader.getUint8(0) === 1 ? 32 : 20);
    // Three five-bit letters, with 1 = a.
    const language = String.fromCharCode(...[10, 5, 0].map((shift) => 96 + ((packed >>> shift) & 31)));
    return /^[a-z]{3}$/.test(language) && language !== 'und' ? language : '';
}

function trackName(handler?: DataView) {
    if (!handler || handler.byteLength <= 24) {
        return '';
    }
    // QuickTime uses a length byte, MP4 a null-terminated UTF-8 string.
    const bytes = new Uint8Array(handler.buffer, handler.byteOffset + 24, handler.byteLength - 24);
    const lengthPrefixed = handler.getUint32(4) !== 0 && bytes[0] === bytes.length - 1;
    const start = lengthPrefixed ? 1 : 0;
    const name = decoder
        .decode(bytes.subarray(start, start + 256))
        .split('\0')[0]
        .trim()
        .slice(0, 64);
    return name === 'SubtitleHandler' ? '' : name;
}

const SAMPLE_TABLES = new Set(['stsz', 'stz2', 'stts', 'ctts', 'stsc', 'stco', 'co64']);

function textTable(media: DataView) {
    const table = child(child(media, 'minf'), 'stbl');
    const descriptions = child(table, 'stsd');
    if (
        !table ||
        !descriptions ||
        descriptions.getUint32(4) !== 1 ||
        !TEXT_SAMPLE_TYPES.has(readBox(descriptions, 8, descriptions.byteLength).type)
    ) {
        return;
    }
    const result = new Map<string, DataView>();
    for (const { type, data } of children(table)) {
        if (SAMPLE_TABLES.has(type)) {
            if (result.has(type) || data.getUint8(0) > (type === 'ctts' ? 1 : 0)) {
                throw new Error('Invalid MP4 sample table');
            }
            result.set(type, data);
        }
    }
    return result;
}

// Chapter titles can use the same sample entries as subtitles. A chap
// reference in another track identifies the chapter track by its ID.
function chapterTrackIds(movie: DataView) {
    const ids = new Set<number>();
    let remaining = MAX_CHAPTER_REFERENCES;
    for (const { type, data } of children(movie)) {
        if (type !== 'trak') {
            continue;
        }
        const references = child(data, 'tref');
        if (!references) {
            continue;
        }
        for (const reference of children(references)) {
            if (reference.type !== 'chap') {
                continue;
            }
            const { byteLength } = reference.data;
            remaining -= byteLength / 4;
            if (byteLength % 4 || remaining < 0) {
                throw new Error('Invalid MP4 chapter track references');
            }
            for (let offset = 0; offset < byteLength; offset += 4) {
                ids.add(reference.data.getUint32(offset));
            }
        }
    }
    return ids;
}

function readSampleText(bytes: Uint8Array<ArrayBuffer>) {
    const size = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint16(0);
    if (size > bytes.length - 2) {
        throw new Error('Invalid timed text sample length');
    }
    return decoder.decode(bytes.subarray(2, 2 + size)).trim();
}

export async function openMp4Subtitles(read: MediaRangeReader, fileSize: number): Promise<SubtitleSource> {
    const tracks = new Map<number, SubtitleTrack>();
    const entries = new Map<number, IndexedCue[]>();
    const movie = await readMovieMetadata(read, fileSize);
    const clock = child(movie, 'mvhd');
    if (movie && clock && !child(movie, 'mvex')) {
        const movieTimescale = headerField(clock);
        const chapters = chapterTrackIds(movie);
        let remaining = MAX_SAMPLES;
        let textTracks = 0;
        for (const { type, data } of children(movie)) {
            if (type !== 'trak') {
                continue;
            }
            const media = child(data, 'mdia');
            const table = media && textTable(media);
            if (!media || !table) {
                continue;
            }
            const header = child(data, 'tkhd');
            const mediaHeader = child(media, 'mdhd');
            if (!header || !mediaHeader) {
                continue;
            }
            const id = headerField(header);
            if (chapters.has(id)) {
                continue;
            }
            if (textTracks === MAX_TRACKS) {
                break;
            }
            textTracks++;
            const timescale = headerField(mediaHeader);
            const editOffset = getTrackOffset({ timescale, edits: edits(data) }, movieTimescale);
            const indexed = indexSamples(table, remaining, fileSize, timescale, editOffset);
            if (!indexed) {
                continue;
            }
            const { count, cues } = indexed;
            remaining -= count;
            if (cues.length) {
                tracks.set(id, {
                    number: id,
                    name: trackName(child(media, 'hdlr')),
                    language: trackLanguage(mediaHeader),
                });
                entries.set(id, cues);
            }
        }
    }

    async function* scan(trackNumber: number, seekTime: number, signal: AbortSignal): AsyncGenerator<SubtitleScanStep> {
        const entry = entries.get(trackNumber);
        if (!entry) {
            return;
        }
        for (const { offset, size, startTime, endTime } of entry) {
            if (endTime <= seekTime) {
                continue;
            }
            signal.throwIfAborted();
            yield startTime;
            signal.throwIfAborted();
            const bytes = await read(offset, size, signal);
            signal.throwIfAborted();
            if (bytes.length !== size) {
                throw new Error('Incomplete subtitle sample');
            }
            const text = readSampleText(bytes);
            if (text) {
                yield { startTime, endTime, text };
            }
        }
    }

    return { tracks, scan };
}
