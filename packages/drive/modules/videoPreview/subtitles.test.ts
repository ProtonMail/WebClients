import { afterEach, describe, expect, it, vi } from 'vitest';

import { setupSubtitles } from './setupSubtitles';
import { openMkvSubtitles, parseAssText } from './subtitles';

const encode = (text: string) => new TextEncoder().encode(text);
function join(...parts: Uint8Array<ArrayBuffer>[]) {
    const data = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let offset = 0;
    for (const part of parts) {
        data.set(part, offset);
        offset += part.length;
    }
    return data;
}

function element(id: number, ...parts: Uint8Array<ArrayBuffer>[]) {
    const data = join(...parts);
    const idBytes = [];
    for (let n = id; n; n = Math.floor(n / 256)) {
        idBytes.unshift(n & 255);
    }
    const size = [data.length & 255];
    while (data.length >= 2 ** (7 * size.length) - 1) {
        size.unshift(Math.floor(data.length / 256 ** size.length) & 255);
    }
    size[0] |= 0x80 >> (size.length - 1);
    return join(Uint8Array.of(...idBytes, ...size), data);
}

function cluster(time: number, copies = 1, content = 'caption', precedingBlocks: Uint8Array<ArrayBuffer>[] = []) {
    const group = element(
        0xa0,
        element(0xa1, Uint8Array.of(0x81, 0, 0, 0), encode(content)),
        element(0x9b, Uint8Array.of(0x13, 0x88))
    );
    return element(
        0x1f43b675,
        element(0xe7, Uint8Array.of(time >> 8, time & 255)),
        ...precedingBlocks,
        ...Array<Uint8Array<ArrayBuffer>>(copies).fill(group)
    );
}

const tracks = element(
    0x1654ae6b,
    element(
        0xae,
        element(0xd7, Uint8Array.of(1)),
        element(0x83, Uint8Array.of(17)),
        element(0x86, encode('S_TEXT/UTF8'))
    ),
    element(0xae, element(0xd7, Uint8Array.of(2)), element(0x83, Uint8Array.of(2)), element(0x86, encode('A_AAC')))
);

function movie(...elements: Uint8Array<ArrayBuffer>[]) {
    const bytes = join(element(0x1a45dfa3), element(0x18538067, tracks, ...elements));
    const read = vi.fn(async (offset: number, length: number) => bytes.slice(offset, offset + length));
    return { size: bytes.length, read };
}

function indexedMovie(first: Uint8Array<ArrayBuffer>, next: Uint8Array<ArrayBuffer>, nextTime: number) {
    const seekHead = (position: number) =>
        element(
            0x114d9b74,
            element(
                0x4dbb,
                element(0x53ab, Uint8Array.of(0x1c, 0x53, 0xbb, 0x6b)),
                element(0x53ac, Uint8Array.of(position))
            )
        );
    const cuePoint = (time: number, position: number) =>
        element(
            0xbb,
            element(0xb3, Uint8Array.of(time >> 8, time & 255)),
            element(0xb7, element(0xf7, Uint8Array.of(1)), element(0xf1, Uint8Array.of(position)))
        );
    const firstPosition = tracks.length + seekHead(0).length;
    const nextPosition = firstPosition + first.length;
    const cues = element(0x1c53bb6b, cuePoint(0, firstPosition), cuePoint(nextTime, nextPosition));
    return { source: movie(seekHead(nextPosition + next.length), first, next, cues), cues };
}

function player() {
    const track = { mode: 'disabled', cues: null, addCue: vi.fn(), removeCue: vi.fn() };
    const video = Object.assign(new EventTarget(), {
        paused: true,
        seeking: false,
        currentTime: 0,
        textTracks: new EventTarget(),
        addTextTrack: () => track,
    });
    vi.stubGlobal(
        'VTTCue',
        class {
            constructor(
                readonly startTime: number,
                readonly endTime: number,
                readonly text: string
            ) {}
        }
    );
    const controller = new AbortController();
    return {
        video,
        controller,
        track,
        attach: async (source: ReturnType<typeof movie>, onFailure?: () => void) =>
            setupSubtitles(
                video as unknown as HTMLVideoElement,
                await openMkvSubtitles(source.read, source.size),
                'Subtitles',
                controller.signal,
                onFailure
            ),
    };
}
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

afterEach(() => vi.unstubAllGlobals());

describe('Matroska subtitles', () => {
    it('removes the eight ASS packet fields and formatting, preserving dialogue commas and line breaks', () => {
        expect(parseAssText(encode('12,0,Default,,0,0,0,,{\\i1}Hello, friend{\\i0}\\NAgain'))).toBe(
            'Hello, friend\nAgain'
        );
        expect(parseAssText(encode('12,0,Default,,0,0,0,,Hello'))).toBe('Hello');
        expect(parseAssText(encode('12,0,Default,,0,0,0,,Text{unfinished'))).toBe('Text{unfinished');
    });

    it('rejects an element that would extend past its parent', async () => {
        const bytes = join(element(0x1a45dfa3), element(0x18538067, Uint8Array.of(0xae, 0x85)));
        await expect(
            openMkvSubtitles(async (offset, length) => bytes.slice(offset, offset + length), bytes.length)
        ).rejects.toThrow('Invalid Matroska subtitles');
    });

    it('reports a failed subtitle scan without retrying on each playback update', async () => {
        const source = movie(cluster(0));
        const { video, track, attach, controller } = player();
        const report = vi.fn();
        await attach(source, report);
        try {
            source.read.mockRejectedValue(new Error('Unreadable subtitle block'));
            track.mode = 'showing';
            video.textTracks.dispatchEvent(new Event('change'));
            await settle();
            video.dispatchEvent(new Event('timeupdate'));
            await settle();
            expect(report).toHaveBeenCalledOnce();
            expect(track.addCue).not.toHaveBeenCalled();
        } finally {
            controller.abort();
        }
    });

    it('clears active cues and stops scanning when detached', async () => {
        const source = movie(cluster(0), cluster(20000));
        const { video, track, attach, controller } = player();
        await attach(source);
        track.mode = 'showing';
        video.textTracks.dispatchEvent(new Event('change'));
        await settle();
        expect(track.addCue).toHaveBeenCalledTimes(1);
        controller.abort();
        expect(track.removeCue).toHaveBeenCalledWith(track.addCue.mock.calls[0][0]);
        source.read.mockClear();
        video.dispatchEvent(new Event('seeking'));
        video.textTracks.dispatchEvent(new Event('change'));
        await settle();
        expect(source.read).not.toHaveBeenCalled();
    });

    it('clears stale cues and scans only the final paused seek target', async () => {
        const { video, track, attach } = player();
        const source = movie(cluster(0, 1, 'First'), cluster(10000, 1, 'Final'), cluster(20000, 1, 'Skipped'));
        await attach(source);
        track.mode = 'showing';
        video.textTracks.dispatchEvent(new Event('change'));
        await settle();
        expect(track.addCue).toHaveBeenCalledOnce();
        source.read.mockClear();
        video.seeking = true;
        video.currentTime = 21;
        video.dispatchEvent(new Event('seeking'));
        expect(track.removeCue).toHaveBeenCalledWith(track.addCue.mock.calls[0][0]);
        video.dispatchEvent(new Event('timeupdate'));
        await settle();
        expect(source.read).not.toHaveBeenCalled();
        video.currentTime = 11;
        video.seeking = false;
        video.dispatchEvent(new Event('seeked'));
        await settle();
        expect(track.addCue).toHaveBeenCalledTimes(2);
        expect(track.addCue).toHaveBeenLastCalledWith(expect.objectContaining({ text: 'Final' }));
    });

    it('loads the selected caption while paused and stops at the playback horizon', async () => {
        const last = cluster(60000);
        const source = movie(cluster(0), cluster(20000), last);
        const { video, track, attach } = player();
        await attach(source);
        source.read.mockClear();
        video.paused = false;
        video.dispatchEvent(new Event('play'));
        await settle();
        expect(source.read).not.toHaveBeenCalled();
        video.paused = true;
        track.mode = 'showing';
        video.textTracks.dispatchEvent(new Event('change'));
        await settle();
        expect(track.addCue).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ startTime: 0, endTime: 5, text: 'caption' })
        );
        expect(Math.max(...source.read.mock.calls.map(([offset]) => offset))).toBeLessThan(source.size - last.length);

        video.paused = false;
        video.dispatchEvent(new Event('play'));
        await settle();
        expect(track.addCue).toHaveBeenCalledTimes(1);
        expect(track.addCue.mock.calls[0][0]).toMatchObject({ startTime: 0, endTime: 5, text: 'caption' });
        expect(Math.max(...source.read.mock.calls.map(([offset]) => offset))).toBeLessThan(source.size - last.length);

        video.currentTime = 10;
        video.dispatchEvent(new Event('timeupdate'));
        await settle();
        expect(track.removeCue).toHaveBeenCalledTimes(1);
        expect(track.addCue).toHaveBeenCalledTimes(2);
        track.mode = 'disabled';
        video.textTracks.dispatchEvent(new Event('change'));
        expect(track.removeCue).toHaveBeenCalledTimes(2);
        source.read.mockClear();
        video.currentTime = 60;
        video.dispatchEvent(new Event('seeking'));
        await settle();
        expect(source.read).not.toHaveBeenCalled();
    });

    it('keeps scanning a selected track while paused as long as dense clusters advance', async () => {
        const earlier = Array.from({ length: 9 }, (_, index) => cluster(index * 1000, 500));
        const source = movie(...earlier, cluster(15000, 1, 'Current caption'));
        const { video, track, attach } = player();
        video.currentTime = 15;
        await attach(source);
        track.mode = 'showing';
        video.textTracks.dispatchEvent(new Event('change'));
        await vi.waitFor(() =>
            expect(track.addCue).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: 'Current caption' }))
        );
    });

    it('loads the active cue after another track runs ahead within the same cluster', async () => {
        // Track two has a packet 1.2 s ahead of the cluster time, outside the paused horizon.
        const audio = element(0xa3, Uint8Array.of(0x82, 0x04, 0xb0, 0, 0));
        const source = movie(cluster(10000, 1, 'Active caption', [audio]));
        const { video, track, attach } = player();
        video.currentTime = 10;
        await attach(source);
        track.mode = 'showing';
        video.textTracks.dispatchEvent(new Event('change'));
        await vi.waitFor(() =>
            expect(track.addCue).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: 'Active caption' }))
        );
    });

    it('keeps scanning a dense cluster while its media packets advance toward the active cue', async () => {
        const audio = Array.from({ length: 4100 }, (_, index) => {
            const timestamp = Math.floor(index / 5) * 22;
            return element(0xa3, Uint8Array.of(0x82, timestamp >> 8, timestamp & 255, 0, 0));
        });
        const caption = element(
            0xa0,
            element(0xa1, Uint8Array.of(0x81, 0x48, 0x44, 0), encode('Active cue in a dense cluster')),
            element(0x9b, Uint8Array.of(0x13, 0x88))
        );
        const source = movie(element(0x1f43b675, element(0xe7, Uint8Array.of(0)), ...audio, caption));
        const { video, track, attach } = player();
        video.currentTime = 19;
        await attach(source);
        track.mode = 'showing';
        video.textTracks.dispatchEvent(new Event('change'));
        await vi.waitFor(() =>
            expect(track.addCue).toHaveBeenCalledExactlyOnceWith(
                expect.objectContaining({ text: 'Active cue in a dense cluster' })
            )
        );
    });

    it('does not read the file prefix for a distant seek without a cue index', async () => {
        const source = movie(cluster(0), cluster(60000));
        const { video, track, attach } = player();
        await attach(source);
        source.read.mockClear();
        track.mode = 'showing';
        video.currentTime = 60;
        video.paused = false;
        video.dispatchEvent(new Event('play'));
        await settle();
        expect(source.read).not.toHaveBeenCalled();
    });

    it('shows a cue that started before the nearest indexed cluster when switching mid-caption', async () => {
        const { source } = indexedMovie(cluster(0, 1, 'Already active'), cluster(3000, 1, 'Next caption'), 3000);
        const { video, track, attach } = player();
        video.currentTime = 4;
        video.paused = false;
        await attach(source);
        track.mode = 'showing';
        video.textTracks.dispatchEvent(new Event('change'));
        await vi.waitFor(() =>
            expect(track.addCue).toHaveBeenCalledWith(expect.objectContaining({ text: 'Already active' }))
        );
    });

    it('resumes captions at the next indexed cluster after seeking into a gap', async () => {
        const first = cluster(0);
        const next = cluster(60000, 1, 'after the gap');
        const { source, cues } = indexedMovie(first, next, 60000);
        const firstOffset = source.size - cues.length - next.length - first.length;
        const { video, track, attach } = player();
        await attach(source);
        source.read.mockClear();
        track.mode = 'showing';
        video.currentTime = 40;
        video.paused = false;
        video.dispatchEvent(new Event('seeking'));
        video.dispatchEvent(new Event('seeked'));
        await settle();
        expect(track.addCue).not.toHaveBeenCalled();
        expect(source.read.mock.calls.every(([offset]) => offset >= source.size - cues.length)).toBe(true);

        video.currentTime = 60;
        video.dispatchEvent(new Event('timeupdate'));
        await settle();
        expect(track.addCue).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ startTime: 60, endTime: 65, text: 'after the gap' })
        );
        expect(source.read.mock.calls.every(([offset]) => offset >= firstOffset + first.length)).toBe(true);
    });

    it('skips oversized subtitle blocks before requesting their text', async () => {
        const source = movie(cluster(0, 1, 'x'.repeat(65537)), cluster(1000, 1, 'next'));
        const { video, track, attach } = player();
        await attach(source);
        track.mode = 'showing';
        video.paused = false;
        video.dispatchEvent(new Event('play'));
        await settle();
        expect(track.addCue).toHaveBeenCalledTimes(1);
        expect(track.addCue.mock.calls[0][0].text).toBe('next');
        expect(Math.max(...source.read.mock.calls.map(([, length]) => length))).toBeLessThan(65537);
    });

    it('loads a deferred cue when earlier cues expire without a seek', async () => {
        const source = movie(cluster(0, 256), cluster(1500, 1, 'deferred'));
        const { video, track, attach } = player();
        await attach(source);
        track.mode = 'showing';
        video.paused = false;
        await vi.waitFor(async () => {
            video.dispatchEvent(new Event('timeupdate'));
            await settle();
            expect(track.addCue).toHaveBeenCalledTimes(256);
        });
        video.currentTime = 5.1;
        video.dispatchEvent(new Event('timeupdate'));
        await vi.waitFor(() => expect(track.addCue).toHaveBeenCalledTimes(257));
        expect(track.removeCue).toHaveBeenCalledTimes(256);
        expect(track.addCue.mock.lastCall?.[0].text).toBe('deferred');
    });

    it('caps retained cues even when the native track exposes no cue list', async () => {
        const source = movie(cluster(0, 300), cluster(30000));
        const { video, track, attach } = player();
        await attach(source);
        track.mode = 'showing';
        video.paused = false;
        for (let i = 0; i < 5; i++) {
            video.dispatchEvent(new Event('timeupdate'));
            await settle();
        }
        expect(track.addCue).toHaveBeenCalledTimes(256);
        video.paused = true;
        video.dispatchEvent(new Event('seeking'));
        expect(track.removeCue).toHaveBeenCalledTimes(256);
    });
});
