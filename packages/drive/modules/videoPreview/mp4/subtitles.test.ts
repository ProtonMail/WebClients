// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';

import { getTrackOffset, openMp4Subtitles } from './subtitles';

function box(type: string, data = new Uint8Array(0)) {
    const bytes = new Uint8Array(8 + data.length);
    new DataView(bytes.buffer).setUint32(0, bytes.length);
    bytes.set(new TextEncoder().encode(type), 4);
    bytes.set(data, 8);
    return bytes;
}

function reader(bytes: Uint8Array<ArrayBuffer>) {
    return vi.fn(async (offset: number, length: number) => bytes.slice(offset, offset + length));
}

function words(...values: number[]) {
    const bytes = new Uint8Array(values.length * 4);
    const view = new DataView(bytes.buffer);
    values.forEach((value, index) => view.setUint32(index * 4, value));
    return bytes;
}

// One chunk with two subtitles above the 4 GiB boundary. The first edit
// delays both samples by 1 s and composition offsets move them back 250 ms.
const version1 = 1 << 24;
const chunkOffset = 2 ** 32 + 16;
const sampleTables = {
    stsd: Buffer.concat([words(0, 1), box('tx3g', words(0, 1))]),
    stts: words(0, 1, 2, 1000),
    ctts: words(version1, 1, 2, -250),
    stsc: words(0, 1, 1, 2, 1),
    co64: words(0, 1, 1, 16),
};

function metadata(tables: Record<string, Uint8Array<ArrayBuffer>>) {
    const entries = Object.entries({ ...sampleTables, ...tables }).map(([type, data]) => box(type, data));
    const table = box('minf', box('stbl', Buffer.concat(entries)));
    const clock = words(version1, 0, 0, 0, 0, 1000, 0, 2000, 0x15c70000);
    const media = box('mdia', Buffer.concat([box('mdhd', clock), table]));
    const edit = box('edts', box('elst', words(version1, 2, 0, 1000, -1, -1, 65536, 0, 2000, 0, 0, 65536)));
    const track = box('trak', Buffer.concat([box('tkhd', words(0, 0, 0, 1)), edit, media]));
    return box('moov', Buffer.concat([box('mvhd', clock), track]));
}

describe('MP4 and MOV subtitle discovery', () => {
    it.each(['mp4', 'mov'])('reads only the requested timed text after seeking in %s', async (extension) => {
        const fixture = await readFile(new URL(`../fixtures/with-subtitles.${extension}`, import.meta.url));
        const read = reader(Uint8Array.from(fixture));
        const source = await openMp4Subtitles(read, fixture.length);
        expect(source.tracks.size).toBe(extension === 'mp4' ? 2 : 1);
        expect([...source.tracks.values()].map(({ name, language }) => [name, language])).toEqual(
            extension === 'mp4'
                ? [
                      ['', 'eng'],
                      ['', 'fra'],
                  ]
                : [['', '']]
        );
        const track = [...source.tracks.keys()][0];
        read.mockClear();

        const signal = new AbortController().signal;
        const cues = await Array.fromAsync(source.scan(track, 66, signal));
        expect(cues).toEqual([65, { startTime: 65, endTime: 68, text: 'Later caption' }]);
        expect(read).toHaveBeenCalledOnce();
        const [offset, length] = read.mock.calls[0];
        expect(length).toBe(15);
        expect(fixture.subarray(offset + 2, offset + length).toString()).toBe('Later caption');
    });

    it('does not request subtitle bytes once the current seek is cancelled', async () => {
        const fixture = await readFile(new URL('../fixtures/with-subtitles.mp4', import.meta.url));
        const read = reader(Uint8Array.from(fixture));
        const source = await openMp4Subtitles(read, fixture.length);
        const track = [...source.tracks.keys()][0];
        const controller = new AbortController();
        const scan = source.scan(track, 66, controller.signal);
        expect((await scan.next()).value).toBe(65);

        read.mockClear();
        controller.abort();
        await expect(scan.next()).rejects.toMatchObject({ name: 'AbortError' });
        expect(read).not.toHaveBeenCalled();
    });

    it('reports a truncated timed text sample instead of yielding a partial cue', async () => {
        const fixture = await readFile(new URL('../fixtures/with-subtitles.mp4', import.meta.url));
        const read = reader(Uint8Array.from(fixture));
        const source = await openMp4Subtitles(read, fixture.length);
        const track = [...source.tracks.keys()][0];
        const scan = source.scan(track, 66, new AbortController().signal);
        expect((await scan.next()).value).toBe(65);
        read.mockResolvedValueOnce(Uint8Array.of(0, 13, 65));
        await expect(scan.next()).rejects.toThrow('Incomplete subtitle sample');
    });

    it('preserves subtitle offsets while omitting video sample tables from discovery', async () => {
        const fixture = await readFile(new URL('../fixtures/with-subtitles.mp4', import.meta.url));
        // The first stsz belongs to the video track. Make its sample count exceed the subtitle budget.
        const videoTable = fixture.indexOf('stsz');
        expect(videoTable).toBeGreaterThan(0);
        fixture.writeUInt32BE(1_000_001, videoTable + 12);
        const source = await openMp4Subtitles(reader(Uint8Array.from(fixture)), fixture.length);
        expect(source.tracks.size).toBe(2);
        const track = [...source.tracks.keys()][0];
        const cues = await Array.fromAsync(source.scan(track, 66, new AbortController().signal));
        expect(cues).toEqual([65, { startTime: 65, endTime: 68, text: 'Later caption' }]);
    });

    it('returns no tracks for a video without text even if its sample count is large', async () => {
        const fixture = await readFile(new URL('../fixtures/two-tracks.mp4', import.meta.url));
        const videoTable = fixture.indexOf('stsz');
        expect(videoTable).toBeGreaterThan(0);
        fixture.writeUInt32BE(1_000_001, videoTable + 12);
        await expect(openMp4Subtitles(reader(Uint8Array.from(fixture)), fixture.length)).resolves.toMatchObject({
            tracks: new Map(),
        });
    });

    it('uses the movie clock for an empty edit and the track clock for the media edit', () => {
        const edits = [
            { segmentDuration: 1500, mediaTime: -1, media_rate_integer: 1, media_rate_fraction: 0 },
            { segmentDuration: 10000, mediaTime: 45000, media_rate_integer: 1, media_rate_fraction: 0 },
        ];
        expect(getTrackOffset({ edits, timescale: 90000 }, 1000)).toBe(1);
        expect(getTrackOffset({ edits: edits.slice(1), timescale: 90000 }, 1000)).toBe(-0.5);
    });

    it('clips a caption that starts before zero after applying its media edit', async () => {
        const fixture = await readFile(new URL('../fixtures/with-subtitles.mp4', import.meta.url));
        let edit = -1;
        // The fourth edit list belongs to the first subtitle track in this fixture.
        for (let track = 0; track < 4; track++) {
            edit = fixture.indexOf('elst', edit + 1);
            expect(edit).toBeGreaterThan(0);
        }
        expect(fixture.readUInt8(edit + 4)).toBe(0);
        fixture.writeInt32BE(2_000_000, edit + 16);

        const source = await openMp4Subtitles(reader(Uint8Array.from(fixture)), fixture.length);
        const track = [...source.tracks.keys()][0];
        const scan = source.scan(track, 0, new AbortController().signal);
        expect((await scan.next()).value).toBe(0);
        expect((await scan.next()).value).toEqual({ startTime: 0, endTime: 1, text: 'First caption' });
        await scan.return(undefined);
    });

    it('rejects a top-level box whose declared size crosses the file boundary', async () => {
        const bytes = box('moov');
        new DataView(bytes.buffer).setUint32(0, bytes.length + 1);
        await expect(openMp4Subtitles(reader(bytes), bytes.length)).rejects.toThrow('Invalid MP4 box size');
    });

    it.each([
        [4, [0x34]],
        [8, [3, 4]],
        [16, [0, 3, 0, 4]],
    ] as const)('uses %i-bit compact sizes, 64-bit offsets and signed composition times', async (bits, sizes) => {
        const bytes = metadata({ stz2: Buffer.concat([words(0, bits, 2), Uint8Array.from(sizes)]) });
        const read = reader(bytes);
        const source = await openMp4Subtitles(read, chunkOffset + 7);
        expect(source.tracks.get(1)?.language).toBe('eng');
        read.mockResolvedValueOnce(Uint8Array.of(0, 2, 65, 66));
        const signal = new AbortController().signal;
        expect(await Array.fromAsync(source.scan(1, 1.75, signal))).toEqual([
            1.75,
            { startTime: 1.75, endTime: 2.75, text: 'AB' },
        ]);
        expect(read).toHaveBeenLastCalledWith(chunkOffset + 3, 4, signal);
    });

    it.each([
        ['chapters-only.mp4', []],
        ['with-subtitles-and-chapters.mov', [4]],
    ] as const)('excludes chapter references in %s', async (name, trackIds) => {
        const bytes = Uint8Array.from(await readFile(new URL(`../fixtures/${name}`, import.meta.url)));
        const source = await openMp4Subtitles(reader(bytes), bytes.length);
        expect([...source.tracks.keys()]).toEqual(trackIds);
    });

    it('rejects a truncated chapter reference before indexing tracks', async () => {
        const track = box('trak', box('tref', box('chap', Uint8Array.of(0, 0, 1))));
        const clock = box('mvhd', words(0, 0, 0, 1000));
        const bytes = box('moov', Buffer.concat([clock, track]));
        const read = reader(bytes);
        await expect(openMp4Subtitles(read, bytes.length)).rejects.toThrow('Invalid MP4 chapter track references');
        expect(read).toHaveBeenCalledTimes(2);
    });

    it('keeps the first subtitle track when a later track exceeds the remaining sample budget', async () => {
        const fixture = await readFile(new URL('../fixtures/with-subtitles.mp4', import.meta.url));
        let lastTable = -1;
        for (let track = 0; track < 5; track++) {
            lastTable = fixture.indexOf('stsz', lastTable + 1);
            expect(lastTable).toBeGreaterThan(0);
        }
        fixture.writeUInt32BE(100_000, lastTable + 12);
        const source = await openMp4Subtitles(reader(Uint8Array.from(fixture)), fixture.length);
        expect([...source.tracks.keys()]).toEqual([4]);
        const cues = await Array.fromAsync(source.scan(4, 66, new AbortController().signal));
        expect(cues).toEqual([65, { startTime: 65, endTime: 68, text: 'Later caption' }]);
    });

    it('skips a subtitle track over the sample budget before any sample read', async () => {
        const bytes = metadata({ stsz: words(0, 3, 1_000_001) });
        const read = reader(bytes);
        const source = await openMp4Subtitles(read, chunkOffset + 6);
        expect(source.tracks.size).toBe(0);
        expect(read).toHaveBeenCalledTimes(2);
    });

    it('skips oversized samples without losing the offset of the next cue', async () => {
        const bytes = metadata({ stsz: words(0, 0, 2, 65537, 3) });
        const read = reader(bytes);
        const source = await openMp4Subtitles(read, chunkOffset + 65540);
        read.mockResolvedValueOnce(Uint8Array.of(0, 1, 65));
        const signal = new AbortController().signal;
        expect(await Array.fromAsync(source.scan(1, 0, signal))).toEqual([
            1.75,
            { startTime: 1.75, endTime: 2.75, text: 'A' },
        ]);
        expect(read).toHaveBeenLastCalledWith(chunkOffset + 65537, 3, signal);
    });

    it.each([
        ['missing sizes', 'stsz', words(0, 0, 2, 3), 'sample sizes'],
        ['invalid width', 'stz2', words(0, 32, 2, 3, 3), 'sample sizes'],
        ['unsupported version', 'stts', words(version1, 1, 2, 1000), 'sample table'],
        ['truncated run', 'stts', words(0, 1, 2), 'table length'],
        ['excessive timing run', 'stts', words(0, 1, 0xffffffff, 1), 'timing run'],
        ['incomplete timing', 'ctts', words(0, 1, 1, 0), 'timing table'],
        ['missing chunk', 'stsc', words(0, 1, 2, 2, 1), 'chunk table'],
        ['unknown sample description', 'stsc', words(0, 1, 1, 2, 2), 'chunk run'],
        ['excessive chunk', 'stsc', words(0, 1, 1, 0xffffffff, 1), 'samples in chunk'],
        ['missing samples', 'stsc', words(0, 1, 1, 1, 1), 'chunk table'],
        ['unsafe offset', 'co64', words(0, 1, 0xffffffff, 0), 'subtitle range'],
        ['past EOF', 'co64', words(0, 1, 1, 17), 'subtitle range'],
    ] as const)('rejects a malformed index with %s before reading samples', async (_, type, data, error) => {
        const bytes = metadata(type === 'stz2' ? { stz2: data } : { stsz: words(0, 3, 2), [type]: data });
        const read = reader(bytes);
        await expect(openMp4Subtitles(read, chunkOffset + 6)).rejects.toThrow(error);
        expect(read).toHaveBeenCalledTimes(2);
    });

    it('skips an oversized movie box without requesting its contents', async () => {
        const length = 4 * 1024 * 1024 + 1;
        const bytes = box('moov');
        new DataView(bytes.buffer).setUint32(0, length);
        const read = reader(bytes);
        const source = await openMp4Subtitles(read, length);
        expect(source.tracks.size).toBe(0);
        expect(read).toHaveBeenCalledOnce();
    });

    it('skips fragmented MP4 metadata before reading any sample data', async () => {
        const bytes = box('moov', Buffer.concat([box('mvex'), box('mvhd')]));
        const read = reader(bytes);
        await expect(openMp4Subtitles(read, bytes.length)).resolves.toMatchObject({ tracks: new Map() });
        expect(read.mock.calls).toEqual([
            [0, 16, undefined],
            [0, bytes.length],
        ]);
    });
});
